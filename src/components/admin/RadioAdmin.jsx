import { useEffect, useMemo, useRef, useState } from 'react'
import { collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore'
import { formatDistanceToNow } from 'date-fns'
import {
  Radio, Check, X, ChevronUp, ChevronDown, CircleOff, TriangleAlert, Search, RotateCcw, Shuffle, ListOrdered,
} from 'lucide-react'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { useRadio, useRadioActions } from '../../contexts/RadioContext'
import { onAir, totalSeconds, formatClock } from '../../radio/schedule'
import {
  approvePosts, declinePost, moveOnAir, setShuffle, setStationInfo, forgetPosts,
  measureDuration, isStationMediaUrl, StationFullError,
} from '../../radio/stationAdmin'
import { fetchPostsByIds } from '../../services/catalog'
import { getArtistName, tsToMillis } from '../../utils/tracks'
import ConfirmModal from '../ui/ConfirmModal'

const QUEUE_LIMIT = 500
const APPROVE_CHUNK = 10
const AUTO_CHECK_MAX = 30 // songs looked up automatically for the "deleted by the artist" warning
const MEASURE_CONCURRENCY = 3

function ago(ts) {
  const ms = typeof ts === 'number' ? ts : tsToMillis(ts)
  if (!ms) return ''
  try { return formatDistanceToNow(new Date(ms), { addSuffix: true }) } catch { return '' }
}

function hoursText(seconds) {
  const h = seconds / 3600
  return h >= 1 ? `${h.toFixed(1)} h` : `${Math.max(0, Math.round(seconds / 60))} min`
}

function errorText(err) {
  if (err instanceof StationFullError) return err.message
  if (err && err.code === 'permission-denied') return 'Only the station admin can change the radio.'
  return (err && err.message) || 'Something went wrong. Please try again.'
}

/** Measure several songs, a few at a time. */
async function measureAll(posts, onProgress) {
  const durations = {}
  const failed = []
  let next = 0
  let done = 0
  async function worker() {
    while (next < posts.length) {
      const p = posts[next++]
      try {
        durations[p.id] = await measureDuration(p.audioURL)
      } catch (err) {
        failed.push({ post: p, error: err })
      }
      done += 1
      if (onProgress) onProgress(done, posts.length)
    }
  }
  const workers = []
  for (let i = 0; i < Math.min(MEASURE_CONCURRENCY, posts.length); i++) workers.push(worker())
  await Promise.all(workers)
  return { durations, failed }
}

function StationSettings({ station }) {
  const toast = useToast()
  const [name, setName] = useState(station.name)
  const [freq, setFreq] = useState(station.freq)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setName(station.name); setFreq(station.freq) }, [station.name, station.freq])
  const dirty = name.trim() !== station.name || freq.trim() !== station.freq

  async function save(e) {
    e.preventDefault()
    if (!name.trim()) { toast.error('The station needs a name.'); return }
    setSaving(true)
    try {
      await setStationInfo({ name, freq })
      toast.success('Station details saved.')
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="radio-admin__settings" onSubmit={save}>
      <label className="radio-admin__field">
        <span className="form-label">Station name</span>
        <input value={name} maxLength={40} onChange={e => setName(e.target.value)} />
      </label>
      <label className="radio-admin__field radio-admin__field--short">
        <span className="form-label">Frequency</span>
        <input value={freq} maxLength={8} inputMode="decimal" onChange={e => setFreq(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-secondary btn-sm" disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save'}</button>
    </form>
  )
}

function Preview({ url }) {
  const { powerOff } = useRadioActions()
  // Listening to a submission turns the live radio off so they never overlap.
  return <audio className="radio-admin__preview" controls preload="none" src={url} onPlay={() => powerOff()} />
}

export default function RadioAdmin() {
  const { user } = useAuth()
  const toast = useToast()
  const { station, stationReady, stationError, current } = useRadio()
  const [posts, setPosts] = useState(null)
  const [postsError, setPostsError] = useState(false)
  const [filter, setFilter] = useState('new') // new | older
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState({})        // post id → 'approve' | 'decline' | 'move' | 'off'
  const [problems, setProblems] = useState({}) // post id → message (couldn't be played)
  const [bulk, setBulk] = useState(null)       // { done, total } while approving many
  const [confirmAll, setConfirmAll] = useState(false)
  const [missing, setMissing] = useState(null) // Set of rotation ids whose post is gone
  const [checking, setChecking] = useState(false)
  const [shuffleWanted, setShuffleWanted] = useState(null) // shown at once, saved in the background
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])

  useEffect(() => {
    const q = query(collection(db, 'audioPosts'), orderBy('createdAt', 'desc'), limit(QUEUE_LIMIT))
    return onSnapshot(q, snap => {
      setPosts(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setPostsError(false)
    }, err => {
      console.error('[RadioAdmin] posts listener', err && err.code)
      setPostsError(true)
    })
  }, [])

  const rotation = useMemo(() => (station ? station.rotation : []), [station])
  const onAirIds = useMemo(() => new Set(rotation.map(e => e.id)), [rotation])
  const declinedIds = useMemo(() => new Set(station ? station.declined.map(x => x.id) : []), [station])
  const postsById = useMemo(() => {
    const m = new Map()
    ;(posts || []).forEach(p => m.set(p.id, p))
    return m
  }, [posts])

  // Spot on-air songs whose artist deleted them. Songs among the loaded
  // uploads are known to exist; only the few others are looked up.
  const autoChecked = useRef('')
  useEffect(() => {
    if (!posts || !rotation.length) return
    const unknown = rotation.filter(e => !postsById.has(e.id)).map(e => e.id)
    const key = unknown.join(',')
    if (key === autoChecked.current) return
    autoChecked.current = key
    if (!unknown.length) { setMissing(m => (m && m.size ? new Set() : m)); return }
    if (unknown.length > AUTO_CHECK_MAX) return // large station: the button checks on request
    fetchPostsByIds(unknown, { includeHidden: true })
      .then(found => {
        if (!mounted.current || autoChecked.current !== key) return
        const have = new Set(found.map(p => p.id))
        setMissing(new Set(unknown.filter(id => !have.has(id))))
      })
      .catch(err => console.warn('[RadioAdmin] deleted-song check', err && err.code))
  }, [posts, rotation, postsById])

  const queue = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (posts || []).filter(p => {
      if (onAirIds.has(p.id) || declinedIds.has(p.id) || !p.audioURL) return false
      const isNew = p.hidden === true
      if (filter === 'new' ? !isNew : isNew) return false
      if (!term) return true
      return `${p.title || ''} ${getArtistName(p)} ${p.creatorName || ''}`.toLowerCase().indexOf(term) !== -1
    })
  }, [posts, onAirIds, declinedIds, filter, search])

  const queueCounts = useMemo(() => {
    let fresh = 0, older = 0
    ;(posts || []).forEach(p => {
      if (onAirIds.has(p.id) || declinedIds.has(p.id) || !p.audioURL) return
      if (p.hidden === true) fresh += 1; else older += 1
    })
    return { fresh, older }
  }, [posts, onAirIds, declinedIds])

  const declinedPosts = useMemo(() => {
    if (!station) return []
    return station.declined.slice(0, 60).map(x => ({ ...x, post: postsById.get(x.id) || null }))
  }, [station, postsById])

  const setBusyFor = (id, v) => setBusy(b => {
    const n = { ...b }
    if (v) n[id] = v; else delete n[id]
    return n
  })

  async function approve(list, { useSavedLength = false } = {}) {
    if (!list.length) return
    const many = list.length > 1
    list.forEach(p => setBusyFor(p.id, 'approve'))
    if (many) setBulk({ done: 0, total: list.length })
    let approved = 0
    const failures = []
    try {
      for (let i = 0; i < list.length; i += APPROVE_CHUNK) {
        const chunk = list.slice(i, i + APPROVE_CHUNK)
        let durations = {}
        let ok = chunk
        if (useSavedLength) {
          chunk.forEach(p => { durations[p.id] = Number(p.duration) })
        } else {
          const res = await measureAll(chunk, done => { if (many && mounted.current) setBulk({ done: i + done, total: list.length }) })
          durations = res.durations
          res.failed.forEach(f => failures.push(f))
          const bad = new Set(res.failed.map(f => f.post.id))
          ok = chunk.filter(p => !bad.has(p.id))
        }
        if (ok.length) {
          await approvePosts(ok, durations, user)
          approved += ok.length
        }
      }
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      list.forEach(p => setBusyFor(p.id, null))
      if (mounted.current) setBulk(null)
    }
    if (failures.length) {
      setProblems(pr => {
        const n = { ...pr }
        failures.forEach(f => { n[f.post.id] = f.error && f.error.message ? f.error.message : 'This file could not be played.' })
        return n
      })
      toast.error(`${failures.length} song${failures.length === 1 ? '' : 's'} could not be played here, so ${failures.length === 1 ? 'it was' : 'they were'} not put on air.`)
    }
    if (approved) {
      setProblems(pr => {
        const n = { ...pr }
        list.forEach(p => { if (!failures.some(f => f.post.id === p.id)) delete n[p.id] })
        return n
      })
      toast.success(`${approved} song${approved === 1 ? ' is' : 's are'} now on air.`)
    }
  }

  async function decline(post, opts) {
    setBusyFor(post.id, 'decline')
    try {
      await declinePost(post, user, opts)
      toast.success(opts && opts.wasOnAir ? `“${post.title}” was taken off the air.` : `“${post.title}” was declined.`)
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusyFor(post.id, null)
    }
  }

  async function move(id, dir) {
    setBusyFor(id, 'move')
    try { await moveOnAir(id, dir) } catch (err) { toast.error(errorText(err)) } finally { setBusyFor(id, null) }
  }

  async function toggleShuffle(on) {
    setShuffleWanted(on)
    try {
      await setShuffle(on)
      toast.success(on ? 'Shuffle on: songs play in a new random order every cycle.' : 'Shuffle off: songs play in the order below.')
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      if (mounted.current) setShuffleWanted(null)
    }
  }

  async function checkMissing() {
    setChecking(true)
    try {
      const found = await fetchPostsByIds(rotation.map(e => e.id), { includeHidden: true })
      const have = new Set(found.map(p => p.id))
      const gone = new Set(rotation.filter(e => !have.has(e.id)).map(e => e.id))
      setMissing(gone)
      toast.info(gone.size ? `${gone.size} song${gone.size === 1 ? ' was' : 's were'} deleted by ${gone.size === 1 ? 'its' : 'their'} artist.` : 'Every song on air is still available.')
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setChecking(false)
    }
  }

  async function removeMissing() {
    if (!missing || !missing.size) return
    try {
      await forgetPosts(Array.from(missing))
      toast.success('Removed deleted songs from the air.')
      setMissing(new Set())
    } catch (err) {
      toast.error(errorText(err))
    }
  }

  async function putBackOnAir(item) {
    let post = item.post
    if (!post) {
      try {
        const found = await fetchPostsByIds([item.id], { includeHidden: true })
        post = found[0] || null
      } catch { post = null }
    }
    if (!post) { toast.error('That song no longer exists.'); return }
    approve([post])
  }

  if (stationError && !stationReady) {
    return <div className="notice notice--error">The station couldn’t be loaded. Check your connection and reload the page.</div>
  }
  if (!stationReady || !posts) {
    if (postsError) return <div className="notice notice--error">Submissions couldn’t be loaded. Reload the page to try again.</div>
    return <div className="page-center page-center--inline"><div className="spinner" aria-label="Loading the station" /></div>
  }

  const entries = onAir(station)
  const now = current && current.entry
  const shuffle = shuffleWanted === null ? station.shuffle : shuffleWanted

  return (
    <div className="radio-admin">
      <section className="panel radio-admin__station">
        <div className="radio-admin__now">
          <Radio size={20} className="text-accent" aria-hidden="true" />
          <div className="radio-admin__now-text">
            <span className="radio-admin__kicker">{station.name} · {station.freq} FM</span>
            <strong className="radio-admin__now-title">{now ? `${now.title} — ${now.artist}` : 'Nothing on air yet'}</strong>
            <span className="text-muted radio-admin__now-meta">
              {entries.length} song{entries.length === 1 ? '' : 's'} on air · {hoursText(totalSeconds(entries))} of music
            </span>
          </div>
        </div>
        <StationSettings station={station} />
        <label className="radio-admin__shuffle">
          <span className="switch">
            <input type="checkbox" checked={shuffle} disabled={shuffleWanted !== null} onChange={e => toggleShuffle(e.target.checked)} aria-label="Shuffle" />
            <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
          </span>
          <span>
            <strong>{shuffle ? <><Shuffle size={13} aria-hidden="true" /> Shuffle</> : <><ListOrdered size={13} aria-hidden="true" /> In order</>}</strong>
            <span className="text-muted"> — {shuffle ? 'a new random order every cycle, never the same song twice in a row' : 'songs play in the on-air order below'}</span>
          </span>
        </label>
      </section>

      <section className="panel radio-admin__queue">
        <div className="radio-admin__head">
          <h2 className="panel__title">Waiting for review</h2>
          <div className="segmented radio-admin__filter" role="group" aria-label="Which songs">
            <button type="button" className={`segmented__btn${filter === 'new' ? ' is-active' : ''}`} aria-pressed={filter === 'new'} onClick={() => setFilter('new')}>
              New submissions ({queueCounts.fresh})
            </button>
            <button type="button" className={`segmented__btn${filter === 'older' ? ' is-active' : ''}`} aria-pressed={filter === 'older'} onClick={() => setFilter('older')}>
              Older uploads ({queueCounts.older})
            </button>
          </div>
        </div>
        <p className="field-hint">
          {filter === 'new'
            ? 'Songs people sent to the station. Nothing plays until you approve it.'
            : 'Songs that were already on the site before the radio. Approve the ones you want on air.'}
          {' '}The {QUEUE_LIMIT} most recent uploads are shown.
        </p>

        <div className="radio-admin__tools">
          <label className="radio-admin__search">
            <Search size={14} aria-hidden="true" />
            <input type="search" placeholder="Search title or artist" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search submissions" />
          </label>
          {queue.length > 1 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmAll(true)} disabled={!!bulk}>
              <Check size={14} /> Approve all {queue.length}
            </button>
          )}
        </div>
        {bulk && <p className="notice notice--info" role="status">Checking and approving… {bulk.done} of {bulk.total}</p>}

        {queue.length === 0 ? (
          <p className="text-muted radio-admin__empty">{search ? 'No songs match your search.' : 'All caught up — nothing is waiting.'}</p>
        ) : (
          <ul className="radio-admin__list">
            {queue.map(p => {
              const state = busy[p.id]
              const problem = problems[p.id]
              const external = !isStationMediaUrl(p.audioURL)
              const savedLength = Number(p.duration) > 0
              return (
                <li key={p.id} className="radio-admin__item">
                  <div className="radio-admin__info">
                    <strong className="radio-admin__title">{p.title || 'Untitled'}</strong>
                    <span className="radio-admin__meta">
                      {getArtistName(p)}
                      {p.albumName ? ` · ${p.albumName}` : ''}
                      {savedLength ? ` · ${formatClock(p.duration)}` : ''}
                      {p.createdAt ? ` · ${ago(p.createdAt)}` : ''}
                      {p.creatorName && p.creatorName !== getArtistName(p) ? ` · sent by ${p.creatorName}` : ''}
                    </span>
                    {external && <span className="radio-admin__warn"><TriangleAlert size={12} aria-hidden="true" /> Stored outside the station’s storage</span>}
                    {problem && <span className="radio-admin__warn"><TriangleAlert size={12} aria-hidden="true" /> {problem}</span>}
                  </div>
                  <Preview url={p.audioURL} />
                  <div className="radio-admin__actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => approve([p])} disabled={!!state || !!bulk}>
                      {state === 'approve' ? <span className="spinner spinner--sm" /> : <Check size={14} />} Approve
                    </button>
                    {problem && savedLength && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => approve([p], { useSavedLength: true })} disabled={!!state || !!bulk}>
                        Approve anyway
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm is-danger" onClick={() => decline(p)} disabled={!!state || !!bulk}>
                      {state === 'decline' ? <span className="spinner spinner--sm" /> : <X size={14} />} Decline
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="panel radio-admin__onair">
        <div className="radio-admin__head">
          <h2 className="panel__title">On air ({rotation.length})</h2>
          {rotation.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={checkMissing} disabled={checking}>
              {checking ? <span className="spinner spinner--sm" /> : <RotateCcw size={14} />} Check for deleted songs
            </button>
          )}
        </div>
        {missing && missing.size > 0 && (
          <div className="notice notice--warning">
            {missing.size} song{missing.size === 1 ? '' : 's'} on air {missing.size === 1 ? 'was' : 'were'} deleted by {missing.size === 1 ? 'its' : 'their'} artist, so listeners hear a few seconds of silence when {missing.size === 1 ? 'it comes' : 'they come'} up.
            <button type="button" className="btn btn-secondary btn-sm" onClick={removeMissing}>Remove from the air</button>
          </div>
        )}
        {rotation.length === 0 ? (
          <p className="text-muted radio-admin__empty">No songs on air yet. Approve a submission to start the station.</p>
        ) : (
          <ol className="radio-admin__list radio-admin__list--onair">
            {rotation.map((e, i) => {
              const state = busy[e.id]
              const playing = now && now.id === e.id
              return (
                <li key={e.id} className={`radio-admin__item${playing ? ' is-playing' : ''}`}>
                  <span className="radio-admin__pos">{i + 1}</span>
                  <div className="radio-admin__info">
                    <strong className="radio-admin__title">{e.title}</strong>
                    <span className="radio-admin__meta">
                      {e.artist}{e.album ? ` · ${e.album}` : ''} · {formatClock(e.d)}
                      {e.at ? ` · added ${ago(e.at)}` : ''}
                    </span>
                    {playing && <span className="radio-admin__live">● On air now</span>}
                    {missing && missing.has(e.id) && <span className="radio-admin__warn"><TriangleAlert size={12} aria-hidden="true" /> Deleted by the artist</span>}
                  </div>
                  <div className="radio-admin__actions">
                    {!station.shuffle && (
                      <>
                        <button type="button" className="btn btn-icon btn-ghost" onClick={() => move(e.id, -1)} disabled={!!state || i === 0} aria-label={`Move “${e.title}” up`}><ChevronUp size={16} /></button>
                        <button type="button" className="btn btn-icon btn-ghost" onClick={() => move(e.id, 1)} disabled={!!state || i === rotation.length - 1} aria-label={`Move “${e.title}” down`}><ChevronDown size={16} /></button>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm is-danger"
                      onClick={() => decline({ id: e.id, uid: e.uid, title: e.title }, { wasOnAir: true })}
                      disabled={!!state}
                    >
                      {state === 'decline' ? <span className="spinner spinner--sm" /> : <CircleOff size={14} />} Take off air
                    </button>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      {declinedPosts.length > 0 && (
        <section className="panel radio-admin__off">
          <h2 className="panel__title">Not on air</h2>
          <p className="field-hint">Declined submissions and songs taken off the air. The artist was told; you can still change your mind.</p>
          <ul className="radio-admin__list">
            {declinedPosts.map(item => (
              <li key={item.id} className="radio-admin__item">
                <div className="radio-admin__info">
                  <strong className="radio-admin__title">{item.post ? item.post.title : 'Older song'}</strong>
                  <span className="radio-admin__meta">
                    {item.post ? getArtistName(item.post) : `id ${item.id}`}
                    {item.at ? ` · ${ago(item.at)}` : ''}
                  </span>
                </div>
                {item.post && item.post.audioURL && <Preview url={item.post.audioURL} />}
                <div className="radio-admin__actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => putBackOnAir(item)} disabled={!!busy[item.id] || !!bulk}>
                    {busy[item.id] === 'approve' ? <span className="spinner spinner--sm" /> : <Radio size={14} />} Put on air
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {confirmAll && (
        <ConfirmModal
          title={`Approve all ${queue.length} songs?`}
          message={`Every song in this list${search ? ' (matching your search)' : ''} will be checked and put on air. Songs that can’t be played are skipped.`}
          confirmLabel="Approve all"
          onConfirm={() => { setConfirmAll(false); approve(queue) }}
          onCancel={() => setConfirmAll(false)}
        />
      )}
    </div>
  )
}
