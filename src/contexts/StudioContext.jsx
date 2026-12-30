import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react'
import { useAuth } from './AuthContext'

// ─────────────────────────────────────────────────────────────────────────────
// Upload Studio session (app-level so uploads keep going while the creator
// browses other pages). The heavy logic lives in src/studio/engine.js and is
// only downloaded when the studio is first used.
//
// Item lifecycle:
//   reading → queued → uploading → uploaded → publishing → published
//   reading → invalid            (not an audio file / too large)
//   uploading → failed | cancelled   (retry puts it back to queued)
//   publishing → publish-failed      (retry puts it back to uploaded)
// ─────────────────────────────────────────────────────────────────────────────

const StudioContext = createContext(null)
const StudioStatusContext = createContext({ active: 0, total: 0, unpublished: 0 })

const CONCURRENCY = 2
const NOT_IN_ALBUM = ['invalid', 'cancelled']

let enginePromise = null
export const loadStudioEngine = () => {
  if (!enginePromise) enginePromise = import('../studio/engine').catch(err => { enginePromise = null; throw err })
  return enginePromise
}

const emptyAlbum = () => ({
  albumId: null, existing: false, name: '', artistName: '', genre: '', releaseDate: '',
  description: '', category: 'Music', cover: null, coverUpload: null, existingCoverURL: null,
  existingCoverKey: null, startNumber: 1, artistTouched: false, lastTrackNo: 0,
})

// A cancelled or failed upload can still finish on the server if every byte
// was already sent. Once its item is gone for good (removed / studio reset),
// delete its key a little later so no stray file is left in storage. The key
// is unique to that item, so nothing else can be using it.
function deleteInterrupted(engine, key) {
  setTimeout(() => { engine.deleteR2File(key) }, 5000)
}

const initialState = { mode: 'singles', album: emptyAlbum(), items: [], rightsConfirmed: false, publishing: false, manualOrder: false }

function markTouched(touched, patch) {
  const next = { ...touched }
  Object.keys(patch).forEach(k => { next[k] = true })
  return next
}

function reducer(state, action) {
  switch (action.type) {
    case 'add':
      return { ...state, items: state.items.concat(action.items) }
    case 'update':
      return {
        ...state,
        items: state.items.map(it => (it.id === action.id
          ? { ...it, ...(typeof action.patch === 'function' ? action.patch(it, state) : action.patch) }
          : it)),
      }
    case 'meta':
      return {
        ...state,
        items: state.items.map(it => (it.id === action.id
          ? { ...it, meta: { ...it.meta, ...action.patch }, touched: markTouched(it.touched, action.patch), error: it.status === 'uploaded' ? '' : it.error }
          : it)),
      }
    case 'remove':
      return { ...state, items: state.items.filter(it => it.id !== action.id) }
    case 'move': {
      // Manual move of one item (applied to the latest list, never a stale copy)
      const items = state.items.slice()
      const i = items.findIndex(x => x.id === action.id)
      const j = i + action.dir
      if (i < 0 || j < 0 || j >= items.length) return state
      const t = items[i]; items[i] = items[j]; items[j] = t
      return { ...state, items, manualOrder: true }
    }
    case 'sortAlbum': {
      // Automatic album order (track number, then natural file-name order).
      // Skipped once the creator ordered by hand or numbers were frozen.
      if (state.mode !== 'album' || state.manualOrder || state.items.some(it => it.albumTrackNo)) return state
      const items = state.items.slice().sort((a, b) => {
        const ta = a.trackNumber || 9999
        const tb = b.trackNumber || 9999
        if (ta !== tb) return ta - tb
        return action.compare(a.fileName, b.fileName)
      })
      return items.every((it, i) => it === state.items[i]) ? state : { ...state, items }
    }
    case 'albumSuggest': {
      // Fill empty album fields from embedded tags (never overrides the creator)
      if (state.mode !== 'album') return state
      const a = state.album
      const sg = action.suggest || {}
      const patch = {}
      if (!a.name && sg.name) patch.name = sg.name
      if (!a.artistTouched && !a.artistName && sg.artistName) patch.artistName = sg.artistName
      if (!a.genre && sg.genre) patch.genre = sg.genre
      if (!a.releaseDate && sg.releaseDate) patch.releaseDate = sg.releaseDate
      if (!a.cover && !a.existingCoverURL && sg.cover) patch.cover = sg.cover
      return Object.keys(patch).length ? { ...state, album: { ...a, ...patch } } : state
    }
    case 'mode':
      return { ...state, mode: action.mode }
    case 'album':
      return { ...state, album: { ...state.album, ...action.patch } }
    case 'rights':
      return { ...state, rightsConfirmed: action.value }
    case 'publishing':
      return { ...state, publishing: action.value }
    case 'reset':
      return { ...initialState, album: emptyAlbum(), mode: state.mode }
    default:
      return state
  }
}

/**
 * Track numbers shown in the studio. Numbers are frozen (albumTrackNo) the
 * moment the first album track is published, so removing or adding tracks
 * afterwards never renumbers what is already live.
 */
export function trackNumberPreview(items, startNumber, floor = 0) {
  const map = new Map()
  let max = Number(floor) || 0
  items.forEach(it => {
    if (it.albumTrackNo) { map.set(it.id, it.albumTrackNo); max = Math.max(max, it.albumTrackNo) }
  })
  let next = max ? max + 1 : (Number(startNumber) || 1)
  items.forEach(it => {
    if (NOT_IN_ALBUM.includes(it.status) || map.has(it.id)) return
    map.set(it.id, next)
    next += 1
  })
  return map
}

export function StudioProvider({ children }) {
  const { user, profile } = useAuth()
  const [state, dispatch] = useReducer(reducer, initialState)

  // Latest values for async work (uploads finish long after the render that started them)
  const stateRef = useRef(state)
  stateRef.current = state
  const userRef = useRef(user)
  userRef.current = user
  const profileRef = useRef(profile)
  profileRef.current = profile

  const jobs = useRef(new Map())       // item id → { abort }
  const processing = useRef(Promise.resolve())
  const progressAt = useRef(new Map())
  const albumIdRef = useRef(null)
  const albumCoverPromise = useRef(null)
  const trackNos = useRef(new Map())    // frozen album track numbers
  const inFlight = useRef(new Set())    // ids being published right now
  const done = useRef(new Set())        // ids already published (never publish twice)
  const publishCount = useRef(0)
  const removedIds = useRef(new Set())  // removed while their file was still being read
  const generation = useRef(0)          // bumped by reset(): stale work stops updating

  const update = useCallback((id, patch) => dispatch({ type: 'update', id, patch }), [])
  const findItem = id => stateRef.current.items.find(x => x.id === id)

  // ── upload scheduler ───────────────────────────────────────────────────────
  const pump = useCallback(async () => {
    const hasWork = () => stateRef.current.items.some(it => it.status === 'queued' && it.inspection && !jobs.current.has(it.id))
    if (!userRef.current || !hasWork() || jobs.current.size >= CONCURRENCY) return
    const engine = await loadStudioEngine()
    const u = userRef.current
    if (!u) return
    let slots = CONCURRENCY - jobs.current.size
    for (const item of stateRef.current.items) {
      if (slots <= 0) break
      if (item.status !== 'queued' || !item.inspection || jobs.current.has(item.id)) continue
      slots -= 1
      const job = engine.startAudioUpload(item, u.uid, frac => {
        const now = Date.now()
        if (frac < 1 && now - (progressAt.current.get(item.id) || 0) < 250) return
        progressAt.current.set(item.id, now)
        update(item.id, { progress: frac })
      }, () => update(item.id, { converting: false }))
      jobs.current.set(item.id, job)
      update(item.id, { status: 'uploading', progress: 0, error: '', pendingKey: job.key, converting: !!item.wavPlan })
      job.promise.then(res => {
        jobs.current.delete(item.id)
        if (removedIds.current.has(item.id) || !findItem(item.id)) { engine.deleteR2File(res.key); return } // removed while uploading
        update(item.id, { status: 'uploaded', progress: 1, audioURL: res.url, r2AudioKey: res.key, converting: false })
      }, err => {
        jobs.current.delete(item.id)
        if (err && err.aborted) update(item.id, { status: 'cancelled', error: 'Upload cancelled.', publishWhenReady: false, converting: false })
        else update(item.id, { status: 'failed', error: (err && err.message) || 'Upload failed.', publishWhenReady: false, converting: false })
      }).then(() => setTimeout(() => pumpRef.current(), 0))
    }
  }, [update])
  const pumpRef = useRef(pump)
  useEffect(() => { pumpRef.current = pump }, [pump])

  useEffect(() => { pump() }, [state.items, pump])

  // ── adding files ───────────────────────────────────────────────────────────
  const addFiles = useCallback(async fileList => {
    const files = Array.from(fileList || []).filter(Boolean)
    if (!files.length) return 0
    const engine = await loadStudioEngine()
    const startProfile = profileRef.current
    const startState = stateRef.current
    const startAlbumArtist = startState.mode === 'album' ? startState.album.artistName : ''
    const items = files.map(file => {
      const parsed = engine.parseFileName(file.name)
      // Complete from the start, so a song never waits on its file being read
      // to be submittable (see initialMeta).
      const start = engine.initialMeta(parsed, startProfile, startAlbumArtist)
      return {
        id: engine.newPostId(),
        file,
        fileName: file.name,
        fileSize: file.size,
        status: 'reading',
        progress: 0,
        error: '',
        warning: '',
        inspection: null,
        duration: null,
        audioURL: '',
        r2AudioKey: '',
        cover: null,
        coverFromTags: false,
        coverUpload: null,
        tags: {},
        parsed,
        trackNumber: 0,
        meta: { title: start.title, artistName: start.artistName, genre: '', releaseDate: '', description: '', category: '', tags: '' },
        artistAuto: !!start.artistName, // filled in automatically: the file's own tag may replace it
        note: '',
        touched: {},
        publishWhenReady: false,
        publishedId: null,
      }
    })
    dispatch({ type: 'add', items })

    // Inspect files one at a time (keeps memory low on older phones).
    // The new items may not be rendered yet (this runs right after dispatch),
    // so "still wanted?" is tracked in refs instead of the rendered state.
    const gen = generation.current
    const wanted = id => gen === generation.current && !removedIds.current.has(id)
    processing.current = processing.current.then(async () => {
      for (const item of items) {
        if (!wanted(item.id)) continue
        const res = await engine.processFile(item.file, { withArtwork: true })
        if (!wanted(item.id)) continue
        if (!res.ok) {
          update(item.id, { status: 'invalid', error: res.inspection.error, inspection: res.inspection })
          continue
        }
        const tags = res.tags || {}
        const prof = profileRef.current
        const fromProfile = engine.suggestArtist(prof, '')
        const fromName = engine.titleFromParsed(item.parsed, fromProfile)
        const artistSuggestion = engine.suggestArtist(prof, tags.artist || fromName.artist)
        // Album suggestions first, so a file without its own artist tag can use the album artist
        dispatch({
          type: 'albumSuggest',
          suggest: {
            name: tags.album ? tags.album.slice(0, 120) : '',
            artistName: engine.suggestArtist(prof, tags.albumArtist || tags.artist),
            genre: tags.genre || '',
            releaseDate: tags.releaseDate || '',
            cover: res.picture ? { ...res.picture, fromTags: true } : null,
          },
        })
        update(item.id, (it, st) => {
          const touched = it.touched || {}
          const meta = { ...it.meta }
          if (!touched.title) meta.title = (tags.title || fromName.title || meta.title).slice(0, 80)
          if (!touched.artistName && (it.artistAuto || !meta.artistName)) {
            meta.artistName = st.mode === 'album' && st.album.artistName && !tags.artist ? st.album.artistName : artistSuggestion
          }
          if (!touched.genre && tags.genre) meta.genre = tags.genre
          if (!touched.releaseDate && tags.releaseDate) meta.releaseDate = tags.releaseDate
          return {
            status: it.status === 'reading' ? 'queued' : it.status,
            inspection: res.inspection,
            warning: res.inspection.warning || (res.duration == null ? 'This browser can’t preview the file; it will still be uploaded.' : ''),
            duration: res.duration,
            tags,
            trackNumber: tags.trackNumber || it.parsed.trackNumber || 0,
            cover: it.cover || res.picture || null,
            coverFromTags: !it.cover && !!res.picture,
            meta,
            artistAuto: false,
            // A WAV too big for the upload server is made smaller just before its upload.
            wavPlan: res.wavPlan || null,
            note: res.note || '',
          }
        })
      }
      if (gen === generation.current) dispatch({ type: 'sortAlbum', compare: engine.naturalCompare })
    }).catch(err => console.error('[Studio] processing failed', err))
    return items.length
  }, [update])

  // ── item actions ───────────────────────────────────────────────────────────
  const setMeta = useCallback((id, patch) => dispatch({ type: 'meta', id, patch }), [])

  const setItemCover = useCallback((id, cover) => {
    const it = findItem(id)
    if (it && it.coverUpload && it.coverUpload.key && it.status !== 'published') {
      const key = it.coverUpload.key
      loadStudioEngine().then(e => e.deleteR2File(key)).catch(() => {})
    }
    update(id, { cover, coverUpload: null, coverFromTags: false })
  }, [update])

  const cancelItem = useCallback(id => {
    const job = jobs.current.get(id)
    if (job) job.abort()
    else update(id, it => (it.status === 'queued' || it.status === 'reading' ? { status: 'cancelled', error: 'Upload cancelled.', publishWhenReady: false } : {}))
  }, [update])

  const retryItem = useCallback(id => {
    update(id, it => {
      if (it.status === 'failed' || it.status === 'cancelled') return { status: it.inspection ? 'queued' : 'reading', error: '', progress: 0 }
      if (it.status === 'publish-failed') return { status: 'uploaded', error: '' }
      return {}
    })
  }, [update])

  const setAutoPublish = useCallback((id, value) => update(id, { publishWhenReady: !!value }), [update])

  const removeItem = useCallback(async id => {
    const it = findItem(id)
    if (!it) return
    const job = jobs.current.get(id)
    if (job) job.abort()
    removedIds.current.add(id)
    dispatch({ type: 'remove', id })
    if (it.status !== 'published') {
      const engine = await loadStudioEngine()
      if (it.r2AudioKey) engine.deleteR2File(it.r2AudioKey)
      else if (it.pendingKey) deleteInterrupted(engine, it.pendingKey)
      if (it.coverUpload && it.coverUpload.key) engine.deleteR2File(it.coverUpload.key)
    }
  }, [])

  const moveItem = useCallback((id, dir) => dispatch({ type: 'move', id, dir }), [])

  const setMode = useCallback(mode => {
    dispatch({ type: 'mode', mode })
    if (mode !== 'album') return
    // Switching an existing batch to album mode: use the files' tags for the album
    const first = stateRef.current.items.find(it => it.tags && (it.tags.album || it.tags.artist || it.tags.albumArtist))
    if (first || stateRef.current.items.length) {
      loadStudioEngine().then(engine => {
        if (first) {
          const t = first.tags
          const withCover = stateRef.current.items.find(it => it.coverFromTags && it.cover)
          dispatch({
            type: 'albumSuggest',
            suggest: {
              name: t.album ? t.album.slice(0, 120) : '',
              artistName: engine.suggestArtist(profileRef.current, t.albumArtist || t.artist),
              genre: t.genre || '',
              releaseDate: t.releaseDate || '',
              cover: withCover ? { ...withCover.cover, fromTags: true } : null,
            },
          })
        }
        dispatch({ type: 'sortAlbum', compare: engine.naturalCompare })
      }).catch(() => {})
    }
  }, [])

  const setAlbum = useCallback(patch => {
    const next = { ...patch }
    const has = k => Object.prototype.hasOwnProperty.call(next, k)
    if (has('albumId')) albumIdRef.current = next.albumId
    if (has('cover') || has('existingCoverURL')) {
      albumCoverPromise.current = null
      const s = stateRef.current
      const prev = s.album.coverUpload
      const inUse = s.items.some(it => it.status === 'published' || it.status === 'publishing')
      if (prev && prev.key && !inUse) loadStudioEngine().then(e => e.deleteR2File(prev.key)).catch(() => {})
      next.coverUpload = null
    }
    dispatch({ type: 'album', patch: next })
  }, [])
  const setRights = useCallback(value => dispatch({ type: 'rights', value }), [])

  /** Copy the album artist into tracks (all, or only those not edited by hand). */
  const applyAlbumArtist = useCallback((force = false, nameArg) => {
    const { album, items } = stateRef.current
    const name = nameArg != null ? nameArg : album.artistName
    if (!name || !String(name).trim()) return
    items.forEach(it => {
      if (it.status === 'published' || it.status === 'publishing') return
      if (force || !it.touched.artistName) {
        dispatch({ type: 'update', id: it.id, patch: x => ({ meta: { ...x.meta, artistName: name }, artistAuto: false, touched: force ? { ...x.touched, artistName: false } : x.touched }) })
      }
    })
  }, [])

  // ── publishing ─────────────────────────────────────────────────────────────
  const ensureAlbumCover = useCallback(async engine => {
    const { album } = stateRef.current
    if (album.coverUpload) return album.coverUpload
    if (!album.cover) return album.existingCoverURL ? { url: album.existingCoverURL, key: album.existingCoverKey } : null
    if (!albumCoverPromise.current) {
      const u = userRef.current
      const albumWithId = { ...album, albumId: albumIdRef.current }
      albumCoverPromise.current = engine.uploadAlbumCover(albumWithId, u.uid).then(res => {
        dispatch({ type: 'album', patch: { coverUpload: res } })
        return res
      }).catch(err => { albumCoverPromise.current = null; throw err })
    }
    return albumCoverPromise.current
  }, [])

  const publishChecked = useCallback(async (it, s, u, engine) => {
    const id = it.id

    // Re-validate at publish time (fields may have changed since the click).
    const errors = engine.validateItemMeta(it.meta, s.mode)
    const albumErrors = s.mode === 'album' ? engine.validateAlbum(s.album) : {}
    if (Object.keys(errors).length || Object.keys(albumErrors).length || !s.rightsConfirmed) {
      update(id, { publishWhenReady: false, error: !s.rightsConfirmed ? 'Confirm you have the rights to these songs, then submit again.' : 'Fix the fields marked in red, then tap “Submit this song”.' })
      return false
    }

    update(id, { status: 'publishing', error: '' })
    try {
      let albumInfo = null
      if (s.mode === 'album') {
        const cover = await ensureAlbumCover(engine)
        const a = stateRef.current.album
        albumInfo = {
          albumId: albumIdRef.current,
          name: a.name, artistName: a.artistName, genre: a.genre, releaseDate: a.releaseDate,
          description: a.description, category: a.category,
          coverURL: cover ? cover.url : null, coverKey: cover ? cover.key : null,
        }
      }
      const ownCover = !!it.cover && (s.mode !== 'album' || !it.coverFromTags)
      let trackCover = it.coverUpload
      if (ownCover && !trackCover) {
        trackCover = await engine.uploadTrackCover(it, u.uid)
        update(id, { coverUpload: trackCover })
      }
      let trackNumber = null
      if (s.mode === 'album') {
        // Freeze numbers for every album track still in the list (synchronous,
        // so concurrent publishes agree), then use this track's number.
        const current = stateRef.current
        const known = new Map(trackNos.current)
        let floor = 0
        known.forEach(n => { if (n > floor) floor = n })
        const preview = trackNumberPreview(
          current.items.map(x => (known.has(x.id) ? { ...x, albumTrackNo: known.get(x.id) } : x)),
          current.album.startNumber,
          floor,
        )
        let last = 0
        preview.forEach((n, itemId) => {
          if (!trackNos.current.has(itemId)) {
            trackNos.current.set(itemId, n)
            update(itemId, { albumTrackNo: n })
          }
        })
        trackNos.current.forEach(n => { if (n > last) last = n })
        dispatch({ type: 'album', patch: { lastTrackNo: last } })
        trackNumber = trackNos.current.get(id) || null
      }
      const data = engine.buildPostData({
        item: { ...it, trackNumber },
        albumInfo,
        user: u,
        profile: profileRef.current,
        trackCover: ownCover ? trackCover : null,
      })
      await engine.writePost(it, data, u.uid)
      done.current.add(id)
      update(id, { status: 'published', publishedId: it.id, publishWhenReady: false, publishedData: { ...data, id: it.id, createdAt: Date.now(), rightsConfirmedAt: null } })
      return true
    } catch (err) {
      console.error('[Studio] publish failed', err)
      update(id, { status: 'publish-failed', publishWhenReady: false, error: engine.publishErrorMessage(err) })
      return false
    }
  }, [update, ensureAlbumCover])

  const publishOne = useCallback(async (id, engine) => {
    const s = stateRef.current
    const u = userRef.current
    const it = s.items.find(x => x.id === id)
    if (!u || !it || (it.status !== 'uploaded' && it.status !== 'publish-failed')) return false
    if (inFlight.current.has(id) || done.current.has(id)) return false
    inFlight.current.add(id)
    try {
      return await publishChecked(it, s, u, engine)
    } finally {
      inFlight.current.delete(id)
    }
  }, [publishChecked])

  /**
   * Publish the given items. Items still uploading are marked to publish
   * automatically as soon as their upload finishes.
   */
  const publish = useCallback(async ids => {
    const engine = await loadStudioEngine()
    const s = stateRef.current
    if (s.mode === 'album' && !albumIdRef.current) {
      albumIdRef.current = s.album.albumId || engine.newAlbumId()
      dispatch({ type: 'album', patch: { albumId: albumIdRef.current } })
    }
    const ready = []
    ids.forEach(id => {
      const it = s.items.find(x => x.id === id)
      if (!it) return
      if (it.status === 'uploaded' || it.status === 'publish-failed') ready.push(id)
      else if (['reading', 'queued', 'uploading'].includes(it.status)) update(id, { publishWhenReady: true })
    })
    if (!ready.length) return 0
    publishCount.current += 1
    if (publishCount.current === 1) dispatch({ type: 'publishing', value: true })
    let ok = 0
    try {
      for (const id of ready) {
        if (await publishOne(id, engine)) ok += 1
      }
    } finally {
      publishCount.current -= 1
      if (publishCount.current === 0) dispatch({ type: 'publishing', value: false })
    }
    return ok
  }, [publishOne, update])

  // Tracks marked "publish when ready" go live as soon as their upload finishes.
  useEffect(() => {
    const ready = state.items.filter(it => it.publishWhenReady && it.status === 'uploaded' && !inFlight.current.has(it.id))
    if (ready.length) publish(ready.map(it => it.id))
  }, [state.items, publish])

  const reset = useCallback(async () => {
    let engine = null
    try { engine = await loadStudioEngine() } catch { engine = null }
    for (const job of jobs.current.values()) job.abort()
    jobs.current.clear()
    const s = stateRef.current
    if (engine) {
      s.items.forEach(it => {
        if (it.status !== 'published') {
          if (it.r2AudioKey) engine.deleteR2File(it.r2AudioKey)
          else if (it.pendingKey) deleteInterrupted(engine, it.pendingKey)
          if (it.coverUpload && it.coverUpload.key) engine.deleteR2File(it.coverUpload.key)
        }
      })
      const anyPublished = s.items.some(it => it.status === 'published')
      if (!anyPublished && s.album.coverUpload && s.album.coverUpload.key) engine.deleteR2File(s.album.coverUpload.key)
    }
    albumCoverPromise.current = null
    albumIdRef.current = null
    done.current = new Set()
    trackNos.current = new Map()
    removedIds.current = new Set()
    generation.current += 1
    dispatch({ type: 'reset' })
  }, [])

  // Abort everything if the user signs out.
  useEffect(() => {
    if (!user && stateRef.current.items.length) reset()
  }, [user, reset])

  // Warn before closing the tab while work would be lost.
  const unfinished = state.items.some(it => ['reading', 'queued', 'uploading', 'uploaded', 'publishing'].includes(it.status))
  useEffect(() => {
    if (!unfinished) return undefined
    const onBeforeUnload = e => {
      e.preventDefault()
      e.returnValue = ''
      return ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [unfinished])

  const status = useMemo(() => ({
    active: state.items.filter(it => it.status === 'uploading' || it.status === 'queued' || it.status === 'reading').length,
    unpublished: state.items.filter(it => it.status === 'uploaded').length,
    total: state.items.length,
  }), [state.items])

  const value = useMemo(() => ({
    ...state,
    addFiles, setMeta, setItemCover, cancelItem, retryItem, removeItem, moveItem,
    setMode, setAlbum, setRights, applyAlbumArtist, publish, reset, setAutoPublish,
  }), [state, addFiles, setMeta, setItemCover, cancelItem, retryItem, removeItem, moveItem, setMode, setAlbum, setRights, applyAlbumArtist, publish, reset, setAutoPublish])

  return (
    <StudioContext.Provider value={value}>
      <StudioStatusContext.Provider value={status}>{children}</StudioStatusContext.Provider>
    </StudioContext.Provider>
  )
}

export function useStudio() {
  const ctx = useContext(StudioContext)
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider')
  return ctx
}

/** Small, cheap status (upload counts) for the navigation badge. */
export function useStudioStatus() {
  return useContext(StudioStatusContext)
}
