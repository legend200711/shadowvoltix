// ShadowVoltix Music Creator Upload Studio
//
// Multi-song / album uploader built on the EXISTING pipeline:
//   audio + artwork → Cloudflare Worker (unchanged) → R2
//   metadata        → Firestore audioPosts (fields allowed by existing rules)
//
// Flow: add files → edit details (title + artist required) → arrange order →
// publish one, or publish all. Each song uploads only when it is published, so
// nothing is left orphaned in storage if the creator changes their mind.
import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { collection, addDoc, doc, updateDoc, increment, serverTimestamp } from 'firebase/firestore'
import { v4 as uuidv4 } from 'uuid'
import {
  X, Upload, Music, Image as ImageIcon, ChevronUp, ChevronDown, Trash2, RotateCcw,
  Check, AlertTriangle, Disc3, ListMusic, Plus, Pencil, Ban,
} from 'lucide-react'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { uploadToR2, deleteFromR2 } from '../../utils/r2Upload'
import {
  AUDIO_ACCEPT, IMAGE_ACCEPT, validateAudioFile, validateImageFile, probeAudio,
  parseFileName, canPlayHere, formatBytes, formatDuration, fileExt,
} from '../../utils/audioFiles'
import {
  cleanText, cleanMultiline, cleanTags, cleanDate, artistNameError, titleError, safeExt,
} from '../../utils/sanitize'
import { emitCatalogChange } from '../../utils/catalogEvents'

const CATEGORIES = ['Music', 'Beats', 'Remix', 'DJ Mixes', 'Instrumental', 'Funny', 'Comedy', 'Voice', 'Sound Effects', 'Podcast', 'Other']
const CONCURRENCY = 2   // gentle on older phones and slow connections
const RIGHTS_TEXT = 'I own these recordings and artwork, or have permission from the rights holder to publish them on ShadowVoltix, and the artist names are correct.'

let localSeq = 0
const localId = () => `item-${Date.now().toString(36)}-${localSeq++}`

function itemErrors(item) {
  const errs = []
  const t = titleError(item.title)
  if (t) errs.push(t)
  const a = artistNameError(item.artist)
  if (a) errs.push(a)
  return errs
}

export default function UploadStudio({ onClose }) {
  const { user, profile } = useAuth()
  const toast = useToast()

  const defaultArtist = cleanText(profile?.artistName || '', 80)
  const [mode, setMode] = useState('singles')          // 'singles' | 'album'
  const [items, setItems] = useState([])
  const [sharedArtist, setSharedArtist] = useState(defaultArtist)
  const [album, setAlbum] = useState({
    name: '', category: 'Music', genre: '', releaseDate: '', description: '',
    coverFile: null, coverPreview: null,
  })
  const [rightsConfirmed, setRightsConfirmed] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [editingKey, setEditingKey] = useState(null)
  const [batchRunning, setBatchRunning] = useState(false)

  const audioInputRef = useRef()
  const albumCoverRef = useRef()
  const abortersRef = useRef(new Map())            // item.key → abort()
  const skipKeysRef = useRef(new Set())            // queued songs canceled before they started
  const albumIdRef = useRef(uuidv4())
  const albumCoverRefData = useRef(null)           // { url, key } once uploaded
  const itemsRef = useRef(items)
  itemsRef.current = items
  const previewsRef = useRef(new Set())

  // Release object URLs on unmount (memory matters on older devices)
  useEffect(() => () => {
    previewsRef.current.forEach(u => { try { URL.revokeObjectURL(u) } catch { /* ignore */ } })
    abortersRef.current.forEach(abort => abort())
  }, [])

  const makePreview = (file) => {
    const url = URL.createObjectURL(file)
    previewsRef.current.add(url)
    return url
  }

  const patchItem = useCallback((key, patch) => {
    setItems(list => list.map(it => (it.key === key ? { ...it, ...(typeof patch === 'function' ? patch(it) : patch) } : it)))
  }, [])

  // ── Adding files ────────────────────────────────────────────────────────────
  async function addFiles(fileList) {
    const files = Array.from(fileList || [])
    if (!files.length) return
    const rejected = []
    const accepted = []
    for (const file of files) {
      const v = validateAudioFile(file)
      if (!v.ok) { rejected.push(v.error); continue }
      const parsed = parseFileName(file.name)
      accepted.push({
        key: localId(),
        file,
        mime: v.mime,
        size: file.size,
        duration: null,
        probing: true,
        playable: canPlayHere(v.mime),
        title: cleanText(parsed.title, 80),
        // Artist: creator's shared/profile artist first, else what the file
        // name clearly states. Never a placeholder like "Unknown Artist".
        artist: sharedArtist || parsed.artist || '',
        artistEdited: !sharedArtist && !!parsed.artist,
        parsedTrack: parsed.trackNumber,
        category: 'Music', genre: '', description: '', tags: '', releaseDate: '',
        coverFile: null, coverPreview: null,
        status: 'ready', loaded: 0, error: null, publishedId: null,
      })
    }
    rejected.slice(0, 3).forEach(msg => toast.error(msg))
    if (rejected.length > 3) toast.error(`${rejected.length - 3} more files were skipped.`)
    if (!accepted.length) return

    setItems(list => {
      const merged = [...list, ...accepted]
      // In album mode, honour track numbers found in file names ("01 - …")
      if (mode === 'album' && accepted.some(a => a.parsedTrack)) {
        const done = merged.filter(i => i.status === 'published')
        const rest = merged.filter(i => i.status !== 'published')
          .sort((a, b) => (a.parsedTrack ?? 999) - (b.parsedTrack ?? 999))
        return [...done, ...rest]
      }
      return merged
    })

    // Probe durations one at a time (keeps memory low on older devices)
    for (const it of accepted) {
      const { duration } = await probeAudio(it.file)
      patchItem(it.key, { duration, probing: false })
    }
  }

  function handleDrop(e) {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files)
  }

  // ── Editing helpers ─────────────────────────────────────────────────────────
  function applySharedArtist(value) {
    setSharedArtist(value)
    // Apply to every song the creator hasn't individually edited
    setItems(list => list.map(it =>
      it.status === 'published' || it.artistEdited ? it : { ...it, artist: value }
    ))
  }

  function move(key, dir) {
    setItems(list => {
      const i = list.findIndex(x => x.key === key)
      const j = i + dir
      if (i < 0 || j < 0 || j >= list.length) return list
      const next = list.slice()
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  function removeItem(key) {
    const it = itemsRef.current.find(x => x.key === key)
    if (it?.coverPreview) { URL.revokeObjectURL(it.coverPreview); previewsRef.current.delete(it.coverPreview) }
    setItems(list => list.filter(x => x.key !== key))
    if (editingKey === key) setEditingKey(null)
  }

  function cancelItem(key) {
    const abort = abortersRef.current.get(key)
    if (abort) abort()
    else {
      // Waiting in the batch: tell the batch worker to skip it
      skipKeysRef.current.add(key)
      patchItem(key, { status: 'canceled', error: null })
    }
  }

  function setItemCover(key, file) {
    const err = validateImageFile(file)
    if (err) { toast.error(err); return }
    patchItem(key, it => {
      if (it.coverPreview) URL.revokeObjectURL(it.coverPreview)
      return { coverFile: file, coverPreview: makePreview(file) }
    })
  }

  function setAlbumCover(file) {
    const err = validateImageFile(file)
    if (err) { toast.error(err); return }
    albumCoverRefData.current = null
    setAlbum(a => ({ ...a, coverFile: file, coverPreview: makePreview(file) }))
  }

  // ── Validation ──────────────────────────────────────────────────────────────
  const errorsByKey = useMemo(() => {
    const m = {}
    for (const it of items) m[it.key] = itemErrors(it)
    return m
  }, [items])

  const albumError = mode === 'album' && !cleanText(album.name, 100) ? 'Album name is required for album uploads.' : null

  // ── Publishing ──────────────────────────────────────────────────────────────
  async function ensureAlbumCover() {
    if (mode !== 'album' || !album.coverFile) return null
    if (albumCoverRefData.current) return albumCoverRefData.current
    const ext = safeExt(album.coverFile.name, 'jpg')
    const key = `covers/${user.uid}/${albumIdRef.current}/cover.${ext}`
    const { promise } = uploadToR2(album.coverFile, key, { contentType: album.coverFile.type, userId: user.uid })
    const url = await promise
    albumCoverRefData.current = { url, key }
    return albumCoverRefData.current
  }

  async function publishOne(item, trackNumber, albumCover) {
    const audioId = uuidv4()
    const ext = safeExt(item.file.name, fileExt(item.file.name) || 'mp3')
    const audioKey = `audio/${user.uid}/${audioId}/audio.${ext}`
    let audioUploaded = false
    let coverKey = null
    patchItem(item.key, { status: 'uploading', loaded: 0, error: null })
    try {
      const up = uploadToR2(item.file, audioKey, {
        contentType: item.mime,
        userId: user.uid,
        onProgress: (loaded) => patchItem(item.key, { loaded }),
      })
      abortersRef.current.set(item.key, up.abort)
      const audioURL = await up.promise
      audioUploaded = true
      abortersRef.current.delete(item.key)
      patchItem(item.key, { status: 'saving', loaded: item.size })

      let coverURL = albumCover?.url || null
      if (mode === 'singles' && item.coverFile) {
        coverKey = `covers/${user.uid}/${audioId}/cover.${safeExt(item.coverFile.name, 'jpg')}`
        coverURL = await uploadToR2(item.coverFile, coverKey, { contentType: item.coverFile.type, userId: user.uid }).promise
      }

      const isAlbum = mode === 'album'
      const albumName = isAlbum ? cleanText(album.name, 100) : ''
      const artistName = cleanText(item.artist, 80)
      const data = {
        title: cleanText(item.title, 80),
        description: cleanMultiline(item.description, 500),
        category: isAlbum ? album.category : item.category,
        genre: cleanText(isAlbum ? (item.genre || album.genre) : item.genre, 40),
        tags: cleanTags(item.tags),
        audioURL,
        coverURL,
        duration: item.duration || null,
        fileSize: item.size,
        mimeType: item.mime,
        uid: user.uid,
        creatorName: profile?.displayName || user.displayName || 'Anonymous',
        creatorPhotoURL: profile?.photoURL || user.photoURL || null,
        artistName,
        releaseDate: cleanDate(isAlbum ? album.releaseDate : item.releaseDate),
        likeCount: 0,
        commentCount: 0,
        playCount: 0,
        createdAt: serverTimestamp(),
        hidden: false,
        r2AudioKey: audioKey,
        // Album artwork is shared by every track, so it's recorded separately
        // and never deleted when a single track is removed.
        r2CoverKey: coverKey,
        storageProvider: 'r2',
        rightsConfirmed: true,
        rightsStatement: RIGHTS_TEXT,
        rightsConfirmedAt: serverTimestamp(),
      }
      if (isAlbum) {
        Object.assign(data, {
          albumId: albumIdRef.current,
          albumName,
          albumArtist: cleanText(sharedArtist, 80) || artistName,
          albumDescription: cleanMultiline(album.description, 500),
          trackNumber,
          r2AlbumCoverKey: albumCover?.key || null,
        })
      }
      const ref = await addDoc(collection(db, 'audioPosts'), data)
      updateDoc(doc(db, 'users', user.uid), { audioCount: increment(1) }).catch(() => {})
      patchItem(item.key, { status: 'published', publishedId: ref.id, error: null })
      // Every open page refreshes as each song goes live
      emitCatalogChange('published', [ref.id])
      return true
    } catch (err) {
      abortersRef.current.delete(item.key)
      // Clean up anything uploaded for a song that didn't get published
      if (audioUploaded) deleteFromR2(audioKey)
      if (coverKey) deleteFromR2(coverKey)
      if (err?.canceled) {
        patchItem(item.key, { status: 'canceled', loaded: 0, error: null })
      } else {
        const msg = err?.code === 'permission-denied'
          ? 'Permission denied — your account may be disabled or signed out.'
          : (err?.message || 'Upload failed.')
        patchItem(item.key, { status: 'error', loaded: 0, error: msg })
      }
      return false
    }
  }

  async function publish(keys) {
    if (!user) { toast.error('Sign in to publish music.'); return }
    if (profile?.disabled) { toast.error('Your account is disabled and cannot publish.'); return }
    setShowErrors(true)
    const list = itemsRef.current
    const targets = list.filter(it => keys.includes(it.key) && ['ready', 'error', 'canceled'].includes(it.status))
    if (!targets.length) return
    const invalid = targets.filter(it => errorsByKey[it.key]?.length)
    if (invalid.length || albumError) {
      toast.error(albumError || `${invalid.length} song${invalid.length > 1 ? 's need' : ' needs'} a title and artist name before publishing.`)
      if (invalid[0]) setEditingKey(invalid[0].key)
      return
    }
    if (!rightsConfirmed) { toast.error('Please confirm the ownership declaration before publishing.'); return }

    setBatchRunning(true)
    let albumCover = null
    try {
      albumCover = await ensureAlbumCover()
    } catch (e) {
      toast.error(`Album artwork failed to upload: ${e.message}`)
      setBatchRunning(false)
      return
    }

    // Track numbers follow the on-screen order
    const numberOf = key => itemsRef.current.findIndex(x => x.key === key) + 1
    const targetKeys = new Set(targets.map(t => t.key))
    targetKeys.forEach(k => skipKeysRef.current.delete(k))
    setItems(l => l.map(it => (targetKeys.has(it.key) ? { ...it, status: 'queued', error: null, loaded: 0 } : it)))
    const queue = targets.slice()
    let okCount = 0
    async function worker() {
      while (queue.length) {
        const it = queue.shift()
        const current = itemsRef.current.find(x => x.key === it.key)
        // Skip songs removed or canceled while waiting in the batch
        if (!current || skipKeysRef.current.has(it.key)) continue
        if (await publishOne(current, numberOf(it.key), albumCover)) okCount++
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))
    setBatchRunning(false)
    if (okCount) toast.success(okCount === 1 ? 'Your song is live! 🎧' : `${okCount} songs are live! 🎧`)
  }

  // ── Derived progress ────────────────────────────────────────────────────────
  const active = items.filter(it => ['queued', 'uploading', 'saving', 'published', 'error'].includes(it.status))
  const totalBytes = active.reduce((s, it) => s + it.size, 0)
  const doneBytes = active.reduce((s, it) => s + (it.status === 'published' || it.status === 'saving' ? it.size : it.status === 'uploading' ? it.loaded : 0), 0)
  const overallPct = totalBytes ? Math.round((doneBytes / totalBytes) * 100) : 0
  const uploadingCount = items.filter(it => ['queued', 'uploading', 'saving'].includes(it.status)).length
  const publishable = items.filter(it => ['ready', 'error', 'canceled'].includes(it.status))
  const publishedCount = items.filter(it => it.status === 'published').length
  const invalidCount = publishable.filter(it => errorsByKey[it.key]?.length).length

  function requestClose() {
    if (uploadingCount) {
      if (!window.confirm('Uploads are still in progress. Cancel them and close the studio?')) return
      abortersRef.current.forEach(abort => abort())
    } else if (publishable.length && !window.confirm('Close the studio? Songs that haven\'t been published will be discarded.')) {
      return
    }
    onClose()
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  if (!user) return null

  return (
    <div className="modal-overlay studio-overlay" onClick={e => e.target === e.currentTarget && requestClose()}>
      <div
        className={`modal studio ${dragOver ? 'drag-over' : ''}`}
        role="dialog"
        aria-label="Upload Studio"
        onDragOver={e => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={e => { if (e.currentTarget === e.target) setDragOver(false) }}
        onDrop={handleDrop}
      >
        <div className="modal-header">
          <h3 className="modal-title">Upload Studio</h3>
          <button className="btn btn-icon btn-ghost" onClick={requestClose} aria-label="Close upload studio"><X size={18} /></button>
        </div>

        <div className="modal-body">
          {/* Mode switch */}
          <div className="segmented" role="tablist" aria-label="Release type">
            <button role="tab" aria-selected={mode === 'singles'} className={mode === 'singles' ? 'active' : ''} disabled={publishedCount > 0 || batchRunning} onClick={() => setMode('singles')}>
              <ListMusic size={15} /> Songs / Singles
            </button>
            <button role="tab" aria-selected={mode === 'album'} className={mode === 'album' ? 'active' : ''} disabled={publishedCount > 0 || batchRunning} onClick={() => setMode('album')}>
              <Disc3 size={15} /> Album / EP
            </button>
          </div>

          {/* Shared artist + album details */}
          <div className="studio-section">
            <div className="form-group">
              <label className="form-label" htmlFor="studio-artist">
                {mode === 'album' ? 'Album artist *' : 'Artist name *'}
              </label>
              <input
                id="studio-artist"
                type="text"
                value={sharedArtist}
                onChange={e => applySharedArtist(e.target.value)}
                placeholder="Who performed these songs?"
                maxLength={80}
                autoComplete="off"
              />
              <span className="form-hint">Applied to every song. You can still change the artist on individual songs.</span>
            </div>

            {mode === 'album' && (
              <>
                <div className="studio-album-row">
                  <button type="button" className="studio-cover" onClick={() => albumCoverRef.current?.click()} aria-label="Choose album artwork">
                    {album.coverPreview ? <img src={album.coverPreview} alt="Album artwork" /> : <><ImageIcon size={22} /><span>Artwork</span></>}
                  </button>
                  <input ref={albumCoverRef} type="file" accept={IMAGE_ACCEPT} hidden onChange={e => { const f = e.target.files[0]; if (f) setAlbumCover(f); e.target.value = '' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                      <label className="form-label" htmlFor="studio-album">Album name *</label>
                      <input id="studio-album" type="text" value={album.name} maxLength={100} placeholder="Album or EP title"
                        onChange={e => setAlbum(a => ({ ...a, name: e.target.value }))} />
                      {showErrors && albumError && <span className="form-error">{albumError}</span>}
                    </div>
                  </div>
                </div>
                <div className="studio-grid">
                  <div className="form-group">
                    <label className="form-label" htmlFor="studio-cat">Category</label>
                    <select id="studio-cat" value={album.category} onChange={e => setAlbum(a => ({ ...a, category: e.target.value }))}>
                      {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="studio-genre">Genre</label>
                    <input id="studio-genre" type="text" value={album.genre} maxLength={40} placeholder="e.g. Hip-Hop"
                      onChange={e => setAlbum(a => ({ ...a, genre: e.target.value }))} />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="studio-date">Release date</label>
                    <input id="studio-date" type="date" value={album.releaseDate}
                      onChange={e => setAlbum(a => ({ ...a, releaseDate: e.target.value }))} />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="studio-adesc">Album description</label>
                  <textarea id="studio-adesc" rows={2} maxLength={500} value={album.description} placeholder="Tell listeners about this release…"
                    onChange={e => setAlbum(a => ({ ...a, description: e.target.value }))} />
                </div>
              </>
            )}
          </div>

          {/* Drop zone */}
          <div
            className={`upload-dropzone ${dragOver ? 'drag-over' : ''} ${items.length ? 'compact' : ''}`}
            onClick={() => audioInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && audioInputRef.current?.click()}
          >
            {items.length ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}><Plus size={18} /> Add more songs</span>
            ) : (
              <>
                <Music size={36} style={{ color: 'var(--neon-blue)', marginBottom: '0.5rem' }} />
                <p style={{ fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: '1rem', marginBottom: '0.35rem' }}>
                  {mode === 'album' ? 'Select or drop your album tracks' : 'Select or drop one or more songs'}
                </p>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>MP3 · WAV · M4A · AAC · FLAC · OGG · WebM</p>
                <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Up to 50 MB per song (upload server limit) · no length limit</p>
              </>
            )}
          </div>
          <input ref={audioInputRef} type="file" accept={AUDIO_ACCEPT} multiple hidden
            onChange={e => { addFiles(e.target.files); e.target.value = '' }} />

          {/* Overall progress */}
          {active.length > 0 && (
            <div className="studio-overall" aria-live="polite">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '0.35rem' }}>
                <span>{uploadingCount ? `Uploading ${uploadingCount} of ${active.length}…` : `${publishedCount} of ${items.length} published`}</span>
                <span style={{ color: 'var(--neon-blue)', fontWeight: 700 }}>{overallPct}%</span>
              </div>
              <div className="upload-progress"><div className="upload-progress__fill" style={{ width: `${overallPct}%` }} /></div>
            </div>
          )}

          {/* Track list */}
          {items.length > 0 && (
            <ol className="studio-list">
              {items.map((it, idx) => {
                const errs = errorsByKey[it.key] || []
                const busy = it.status === 'uploading' || it.status === 'saving' || it.status === 'queued'
                const done = it.status === 'published'
                const editable = !busy && !done
                const pct = it.size ? Math.round((it.loaded / it.size) * 100) : 0
                const open = editingKey === it.key
                return (
                  <li key={it.key} className={`studio-item status-${it.status} ${errs.length && showErrors && editable ? 'invalid' : ''}`}>
                    <div className="studio-item__row">
                      <span className="studio-item__num">{idx + 1}</span>
                      <div className="studio-item__main" onClick={() => editable && setEditingKey(open ? null : it.key)}>
                        <div className="truncate" style={{ fontWeight: 600, fontSize: '0.88rem' }}>{it.title || <em className="text-muted">Untitled</em>}</div>
                        <div className="truncate" style={{ fontSize: '0.74rem', color: it.artist ? 'var(--text-secondary)' : 'var(--danger)' }}>
                          {it.artist || 'Artist required'} · {it.probing ? '…' : formatDuration(it.duration)} · {formatBytes(it.size)}
                        </div>
                      </div>
                      <div className="studio-item__actions">
                        {editable && (
                          <>
                            <button className="btn btn-icon btn-ghost sm" onClick={() => move(it.key, -1)} disabled={idx === 0} aria-label="Move up"><ChevronUp size={15} /></button>
                            <button className="btn btn-icon btn-ghost sm" onClick={() => move(it.key, 1)} disabled={idx === items.length - 1} aria-label="Move down"><ChevronDown size={15} /></button>
                            <button className="btn btn-icon btn-ghost sm" onClick={() => setEditingKey(open ? null : it.key)} aria-label="Edit details"><Pencil size={14} /></button>
                          </>
                        )}
                        {(it.status === 'uploading' || it.status === 'queued') && (
                          <button className="btn btn-icon btn-ghost sm" onClick={() => cancelItem(it.key)} aria-label="Cancel upload"><Ban size={15} /></button>
                        )}
                        {done && <span className="status-chip ok"><Check size={13} /> Live</span>}
                        {editable && (
                          <button className="btn btn-icon btn-ghost sm danger" onClick={() => removeItem(it.key)} aria-label="Remove song"><Trash2 size={14} /></button>
                        )}
                      </div>
                    </div>

                    {busy && (
                      <div className="studio-item__progress">
                        <div className="upload-progress thin"><div className="upload-progress__fill" style={{ width: `${it.status === 'saving' ? 100 : pct}%` }} /></div>
                        <span>{it.status === 'saving' ? 'Saving…' : it.status === 'queued' ? 'Waiting…' : `${pct}%`}</span>
                      </div>
                    )}
                    {it.status === 'error' && (
                      <div className="studio-item__msg error"><AlertTriangle size={13} /> {it.error}</div>
                    )}
                    {it.status === 'canceled' && <div className="studio-item__msg">Upload canceled.</div>}
                    {!it.playable && editable && (
                      <div className="studio-item__msg warn">
                        <AlertTriangle size={13} /> This browser can’t preview {fileExt(it.file.name).toUpperCase() || 'this'} files. It will upload fine, but some listeners’ devices (often older iPhones for FLAC) may not play it — MP3 or M4A play everywhere.
                      </div>
                    )}
                    {showErrors && editable && errs.length > 0 && (
                      <ul className="studio-item__errors">{errs.map(e => <li key={e}>{e}</li>)}</ul>
                    )}

                    {open && editable && (
                      <div className="studio-item__editor">
                        <div className="form-group">
                          <label className="form-label" htmlFor={`t-${it.key}`}>Song title *</label>
                          <input id={`t-${it.key}`} type="text" maxLength={80} value={it.title} onChange={e => patchItem(it.key, { title: e.target.value })} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`a-${it.key}`}>Artist name *</label>
                          <input id={`a-${it.key}`} type="text" maxLength={80} value={it.artist} placeholder="e.g. Artist feat. Guest"
                            onChange={e => patchItem(it.key, { artist: e.target.value, artistEdited: true })} />
                        </div>
                        {mode === 'singles' && (
                          <>
                            <div className="form-group">
                              <label className="form-label">Artwork</label>
                              <label className="studio-cover-inline">
                                {it.coverPreview ? <img src={it.coverPreview} alt="" /> : <ImageIcon size={18} />}
                                <span>{it.coverFile ? it.coverFile.name : 'Choose image (optional)'}</span>
                                <input type="file" accept={IMAGE_ACCEPT} hidden onChange={e => { const f = e.target.files[0]; if (f) setItemCover(it.key, f); e.target.value = '' }} />
                              </label>
                            </div>
                            <div className="studio-grid">
                              <div className="form-group">
                                <label className="form-label" htmlFor={`c-${it.key}`}>Category</label>
                                <select id={`c-${it.key}`} value={it.category} onChange={e => patchItem(it.key, { category: e.target.value })}>
                                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                              </div>
                              <div className="form-group">
                                <label className="form-label" htmlFor={`g-${it.key}`}>Genre</label>
                                <input id={`g-${it.key}`} type="text" maxLength={40} value={it.genre} onChange={e => patchItem(it.key, { genre: e.target.value })} />
                              </div>
                              <div className="form-group">
                                <label className="form-label" htmlFor={`d-${it.key}`}>Release date</label>
                                <input id={`d-${it.key}`} type="date" value={it.releaseDate} onChange={e => patchItem(it.key, { releaseDate: e.target.value })} />
                              </div>
                            </div>
                          </>
                        )}
                        <div className="form-group">
                          <label className="form-label" htmlFor={`desc-${it.key}`}>Description</label>
                          <textarea id={`desc-${it.key}`} rows={2} maxLength={500} value={it.description} onChange={e => patchItem(it.key, { description: e.target.value })} />
                        </div>
                        <div className="form-group">
                          <label className="form-label" htmlFor={`tags-${it.key}`}>Tags (comma separated)</label>
                          <input id={`tags-${it.key}`} type="text" maxLength={200} value={it.tags} placeholder="bass, chill" onChange={e => patchItem(it.key, { tags: e.target.value })} />
                        </div>
                      </div>
                    )}

                    {editable && (
                      <div className="studio-item__footer">
                        <button className="btn btn-ghost sm" onClick={() => publish([it.key])} disabled={!rightsConfirmed}>
                          {it.status === 'error' || it.status === 'canceled' ? <><RotateCcw size={13} /> Retry</> : <><Upload size={13} /> Publish this song</>}
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ol>
          )}

          {/* Ownership declaration + publish all */}
          {items.length > 0 && (
            <div className="studio-section" style={{ marginTop: '1rem' }}>
              <label className="checkbox-row">
                <input type="checkbox" checked={rightsConfirmed} onChange={e => setRightsConfirmed(e.target.checked)} />
                <span>{RIGHTS_TEXT} I understand content reported as infringing may be removed.</span>
              </label>
              {showErrors && invalidCount > 0 && (
                <p className="form-error" style={{ marginTop: '0.5rem' }}>
                  {invalidCount} song{invalidCount > 1 ? 's need' : ' needs'} attention (title and artist name are required).
                </p>
              )}
              <button
                className="btn btn-primary w-full"
                style={{ marginTop: '0.75rem' }}
                onClick={() => publish(publishable.map(i => i.key))}
                disabled={!publishable.length || !rightsConfirmed || batchRunning}
              >
                <Upload size={16} />
                {uploadingCount && !publishable.length ? 'Publishing…'
                  : publishable.length > 1 ? `Publish all ${publishable.length} songs`
                  : publishable.length === 1 ? 'Publish song' : 'All songs published'}
                {mode === 'album' && publishable.length > 0 ? ' as album' : ''}
              </button>
              {publishedCount > 0 && !uploadingCount && !publishable.length && (
                <button className="btn btn-ghost w-full" style={{ marginTop: '0.5rem' }} onClick={onClose}>Done</button>
              )}
            </div>
          )}

          <p className="studio-legal">
            Only upload music you own or have permission to share. Uploads are public and can be played by anyone, including visitors without an account.
          </p>
        </div>
      </div>
    </div>
  )
}
