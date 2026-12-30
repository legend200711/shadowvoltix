import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  CloudUpload, FolderOpen, Music2, Disc3, X, RotateCcw, ChevronUp, ChevronDown, CircleCheck,
  TriangleAlert, LoaderCircle, ImagePlus, Trash2, Send, ShieldCheck, Info, Clock, Ban,
  LogIn, Lock, Plus, ListMusic,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { useUI } from '../contexts/UIContext'
import { useStudio, trackNumberPreview } from '../contexts/StudioContext'
import { validateItemMeta, validateAlbum } from '../studio/engine'
import {
  AUDIO_ACCEPT, IMAGE_ACCEPT, SUPPORTED_AUDIO_LABEL, prepareImage, formatBytes, formatDuration,
  isLikelyAudioFile, isLikelyCoverImage,
} from '../utils/media'
import {
  CATEGORIES, GENRE_SUGGESTIONS, TITLE_MAX, ARTIST_MAX, ALBUM_MAX, GENRE_MAX, DESCRIPTION_MAX, MAX_AUDIO_BYTES,
} from '../config/constants'
import { fetchCreatorPosts } from '../services/catalog'
import { groupAlbums, formatReleaseDate } from '../utils/tracks'
import Artwork from '../components/common/Artwork'
import ConfirmModal from '../components/ui/ConfirmModal'
import MySubmissions from '../components/radio/MySubmissions'

// ─────────────────────────────────────────────────────────────────────────────
// Submit music — send one song, many singles or a whole album to the station.
// Everything submitted waits for the station admin's approval before it airs.
// Limits shown here are the REAL limits of the existing upload Worker
// (50 MB per audio file, 5 MB per image). There is no length limit.
// ─────────────────────────────────────────────────────────────────────────────

const ACTIVE = ['reading', 'queued', 'uploading']
const PUBLISHABLE = ['reading', 'queued', 'uploading', 'uploaded', 'publish-failed']
const EDITABLE_EXCLUDED = ['invalid', 'published', 'publishing']

const canPickFolders = (() => {
  try {
    if (typeof document === 'undefined') return false
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches
    return !coarse && 'webkitdirectory' in document.createElement('input')
  } catch {
    return false
  }
})()

// ── helpers ──────────────────────────────────────────────────────────────────

function useObjectUrl(blob) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!blob) { setUrl(null); return undefined }
    let u = null
    try { u = URL.createObjectURL(blob) } catch { u = null }
    setUrl(u)
    return () => { if (u) URL.revokeObjectURL(u) }
  }, [blob])
  return url
}

function readAllEntries(reader) {
  return new Promise(resolve => {
    const all = []
    const next = () => reader.readEntries(batch => {
      if (!batch.length) resolve(all)
      else { for (const b of batch) all.push(b); next() }
    }, () => resolve(all))
    next()
  })
}

async function entryToFiles(entry, out, depth = 0) {
  if (!entry || depth > 4 || out.length > 500) return
  if (entry.isFile) {
    await new Promise(resolve => entry.file(f => { out.push(f); resolve() }, () => resolve()))
  } else if (entry.isDirectory) {
    const entries = await readAllEntries(entry.createReader())
    for (const e of entries) await entryToFiles(e, out, depth + 1)
  }
}

/** Files from a drop event — folders are walked when the browser allows it. */
function filesFromDrop(dataTransfer) {
  // webkitGetAsEntry must be called synchronously inside the drop handler.
  const items = dataTransfer && dataTransfer.items
  const entries = []
  if (items && items.length && typeof items[0].webkitGetAsEntry === 'function') {
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind !== 'file') continue
      const entry = items[i].webkitGetAsEntry()
      if (entry) entries.push(entry)
    }
  }
  const plain = Array.from((dataTransfer && dataTransfer.files) || [])
  if (!entries.some(e => e.isDirectory)) return Promise.resolve({ files: plain, folder: false })
  return (async () => {
    const out = []
    for (const e of entries) await entryToFiles(e, out)
    return { files: out, folder: true }
  })()
}

function statusText(it) {
  switch (it.status) {
    case 'reading': return it.publishWhenReady ? 'Reading file… · will be submitted automatically' : 'Reading file…'
    case 'queued': return it.publishWhenReady ? 'Waiting to upload · will be submitted automatically' : 'Waiting to upload'
    case 'uploading': return `${it.converting ? 'Making the WAV smaller to fit…' : `Uploading ${Math.round((it.progress || 0) * 100)}%`}${it.publishWhenReady ? ' · will be submitted automatically' : ''}`
    case 'uploaded': return 'Uploaded — ready to submit'
    case 'publishing': return 'Submitting…'
    case 'published': return 'Submitted — waiting for review'
    case 'publish-failed': return 'Submitting failed'
    case 'failed': return 'Upload failed'
    case 'cancelled': return 'Cancelled'
    case 'invalid': return 'Can’t be uploaded'
    default: return ''
  }
}

function StatusIcon({ status }) {
  if (status === 'published') return <CircleCheck size={18} className="text-success" aria-hidden="true" />
  if (status === 'invalid' || status === 'failed' || status === 'publish-failed') return <TriangleAlert size={18} className="text-danger" aria-hidden="true" />
  if (status === 'cancelled') return <Ban size={18} className="text-muted" aria-hidden="true" />
  if (status === 'uploaded') return <Clock size={18} className="text-accent" aria-hidden="true" />
  return <LoaderCircle size={18} className="spin text-accent" aria-hidden="true" />
}

function FieldError({ error, show, id }) {
  if (!error || !show) return null
  return <p className="field-error" id={id} role="alert">{error}</p>
}

// ── artwork picker ───────────────────────────────────────────────────────────

function CoverPicker({ cover, url, onPick, onClear, label = 'Artwork', size = 'md', disabled }) {
  const inputRef = useRef(null)
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const preview = useObjectUrl(cover && cover.blob) || url || null

  const onChange = async e => {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!f) return
    setBusy(true)
    try {
      onPick(await prepareImage(f))
    } catch (err) {
      toast.error(err.message || 'This image could not be used.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`cover-picker cover-picker--${size}`}>
      <button
        type="button"
        className="cover-picker__btn"
        onClick={() => inputRef.current && inputRef.current.click()}
        disabled={disabled || busy}
        aria-label={preview ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
      >
        {preview
          ? <img src={preview} alt="" className="cover-picker__img" />
          : <span className="cover-picker__empty"><ImagePlus size={size === 'sm' ? 18 : 24} aria-hidden="true" /><span>{label}</span></span>}
        {busy && <span className="cover-picker__busy"><LoaderCircle size={20} className="spin" aria-hidden="true" /></span>}
      </button>
      {preview && onClear && !disabled && (
        <button type="button" className="link-btn cover-picker__clear" onClick={onClear}>Remove</button>
      )}
      <input ref={inputRef} type="file" accept={IMAGE_ACCEPT} onChange={onChange} hidden />
    </div>
  )
}

// ── one file in the list ─────────────────────────────────────────────────────

const StudioItem = memo(function StudioItem({
  item, mode, trackNo, showErrors, orderLocked, isFirst, isLast, albumArtist,
  onMeta, onCover, onCancel, onRetry, onRemove, onMove, onPublish, onAutoPublish,
}) {
  const [more, setMore] = useState(false)
  const errors = useMemo(() => validateItemMeta(item.meta, mode), [item.meta, mode])
  const editable = !EDITABLE_EXCLUDED.includes(item.status)
  const active = ACTIVE.includes(item.status)
  const fid = `si-${item.id}`
  const fmt = item.inspection && item.inspection.label
  const duration = formatDuration(item.duration)
  const set = key => e => onMeta(item.id, { [key]: e.target.value })
  const hasErrors = Object.keys(errors).length > 0
  const sameAsAlbum = mode === 'album' && albumArtist && item.meta.artistName.trim() === albumArtist.trim()

  return (
    <li className={`studio-item is-${item.status}${showErrors && hasErrors && editable ? ' has-errors' : ''}`}>
      <div className="studio-item__head">
        {mode === 'album' && <span className="studio-item__no" title="Track number">{item.status === 'invalid' || item.status === 'cancelled' ? '–' : trackNo}</span>}
        <StatusIcon status={item.status} />
        <div className="studio-item__file">
          <span className="studio-item__name" title={item.fileName}>{item.fileName}</span>
          <span className="studio-item__meta">
            {[fmt, formatBytes(item.fileSize), duration].filter(Boolean).join(' · ')}
          </span>
        </div>
        <div className="studio-item__tools">
          {mode === 'album' && !orderLocked && item.status !== 'published' && (
            <>
              <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => onMove(item.id, -1)} disabled={isFirst} aria-label="Move up"><ChevronUp size={16} /></button>
              <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => onMove(item.id, 1)} disabled={isLast} aria-label="Move down"><ChevronDown size={16} /></button>
            </>
          )}
          {active && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCancel(item.id)}>Cancel</button>
          )}
          {(item.status === 'failed' || item.status === 'cancelled') && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRetry(item.id)}><RotateCcw size={14} /> Retry</button>
          )}
          {item.status !== 'publishing' && (
            <button
              type="button"
              className="btn btn-icon btn-ghost btn-sm"
              onClick={() => onRemove(item.id)}
              aria-label={item.status === 'published' ? 'Hide from this list' : 'Remove'}
              title={item.status === 'published' ? 'Hide from this list (the song stays submitted)' : 'Remove'}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {(item.status === 'uploading' || item.status === 'queued') && (
        <div className="studio-item__progress" aria-hidden="true">
          <div className="studio-item__progress-fill" style={{ width: `${Math.round((item.progress || 0) * 100)}%` }} />
        </div>
      )}
      <p className="studio-item__status" aria-live="polite">{statusText(item)}</p>
      {item.error && <p className="field-error">{item.error}</p>}
      {item.warning && !item.error && item.status !== 'published' && <p className="field-hint field-hint--warning">{item.warning}</p>}
      {item.note && !item.error && <p className="field-hint">{item.note}</p>}

      {editable && (
        <div className="studio-item__body">
          {mode !== 'album' && (
            <CoverPicker
              size="sm"
              cover={item.cover}
              onPick={c => onCover(item.id, c)}
              onClear={() => onCover(item.id, null)}
            />
          )}
          <div className="studio-item__fields">
            <div className="form-row">
              <div className="form-group">
                <label className="form-label" htmlFor={`${fid}-title`}>Title *</label>
                <input
                  id={`${fid}-title`} className={`form-input${showErrors && errors.title ? ' is-invalid' : ''}`}
                  value={item.meta.title} onChange={set('title')} maxLength={TITLE_MAX}
                  aria-invalid={showErrors && !!errors.title} aria-describedby={`${fid}-title-err`}
                  placeholder="Song title"
                />
                <FieldError error={errors.title} show={showErrors} id={`${fid}-title-err`} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor={`${fid}-artist`}>Artist *</label>
                <input
                  id={`${fid}-artist`} className={`form-input${showErrors && errors.artistName ? ' is-invalid' : ''}`}
                  value={item.meta.artistName} onChange={set('artistName')} maxLength={ARTIST_MAX}
                  aria-invalid={showErrors && !!errors.artistName} aria-describedby={`${fid}-artist-err`}
                  placeholder="Who performed this song?" autoComplete="off"
                />
                <FieldError error={errors.artistName} show={showErrors} id={`${fid}-artist-err`} />
                {mode === 'album' && albumArtist && !sameAsAlbum && item.meta.artistName.trim() && (
                  <p className="field-hint">Different from the album artist (e.g. a featured artist).</p>
                )}
              </div>
            </div>

            {(mode !== 'album' || more) && (
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor={`${fid}-genre`}>Genre</label>
                  <input
                    id={`${fid}-genre`} className="form-input" value={item.meta.genre} onChange={set('genre')}
                    maxLength={GENRE_MAX} list="studio-genres" placeholder={mode === 'album' ? 'Same as album' : 'e.g. Hip-Hop'}
                  />
                  <FieldError error={errors.genre} show={showErrors} />
                </div>
                {mode !== 'album' && (
                  <div className="form-group">
                    <label className="form-label" htmlFor={`${fid}-date`}>Release date</label>
                    <input
                      id={`${fid}-date`} className={`form-input${showErrors && errors.releaseDate ? ' is-invalid' : ''}`}
                      value={item.meta.releaseDate} onChange={set('releaseDate')} placeholder="2025 or 2025-06-21" maxLength={10}
                    />
                    <FieldError error={errors.releaseDate} show={showErrors} />
                  </div>
                )}
              </div>
            )}

            {more && (
              <>
                {mode !== 'album' && (
                  <div className="form-group">
                    <label className="form-label" htmlFor={`${fid}-cat`}>Category</label>
                    <select id={`${fid}-cat`} className="form-input" value={item.meta.category || 'Music'} onChange={set('category')}>
                      {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label" htmlFor={`${fid}-desc`}>Description</label>
                  <textarea
                    id={`${fid}-desc`} className="form-input" rows={2} value={item.meta.description}
                    onChange={set('description')} maxLength={DESCRIPTION_MAX}
                    placeholder={mode === 'album' ? 'Optional — the album description is used otherwise' : 'Optional'}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor={`${fid}-tags`}>Tags</label>
                  <input id={`${fid}-tags`} className="form-input" value={item.meta.tags} onChange={set('tags')} placeholder="comma separated, e.g. chill, night" maxLength={300} />
                </div>
              </>
            )}
            <button type="button" className="link-btn" onClick={() => setMore(v => !v)}>
              {more ? 'Fewer details' : (mode === 'album' ? 'More details (genre, description, tags)' : 'More details (category, description, tags)')}
            </button>
          </div>
        </div>
      )}

      <div className="studio-item__foot">
        {(item.status === 'uploaded' || item.status === 'publish-failed') && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPublish([item.id])}>
            <Send size={14} /> {item.status === 'publish-failed' ? 'Try submitting again' : 'Submit this song'}
          </button>
        )}
        {active && (
          item.publishWhenReady
            ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAutoPublish(item.id, false)}>Don’t submit automatically</button>
            : <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPublish([item.id])}><Send size={14} /> Submit when uploaded</button>
        )}
      </div>
    </li>
  )
})

// ── album details ────────────────────────────────────────────────────────────

function AlbumPanel({ album, setAlbum, applyAlbumArtist, showErrors, locked, orderLocked, user, items }) {
  const errors = useMemo(() => validateAlbum(album), [album])
  const [albums, setAlbums] = useState(null)
  const [loadingAlbums, setLoadingAlbums] = useState(false)
  const [albumsError, setAlbumsError] = useState('')
  const toast = useToast()

  const loadAlbums = useCallback(() => {
    if (!user) return
    setLoadingAlbums(true)
    setAlbumsError('')
    fetchCreatorPosts(user.uid, { size: 300, includeHidden: true })
      .then(posts => setAlbums(groupAlbums(posts)))
      .catch(() => setAlbumsError('Could not load your albums. Check your connection and try again.'))
      .finally(() => setLoadingAlbums(false))
  }, [user])

  const chooseNew = () => {
    if (locked) return
    setAlbum({
      existing: false, albumId: null, name: '', artistName: '', genre: '', releaseDate: '', description: '',
      category: 'Music', cover: null, existingCoverURL: null, existingCoverKey: null, startNumber: 1, artistTouched: false,
    })
  }

  const chooseExisting = albumId => {
    if (locked) return
    const a = (albums || []).find(x => x.albumId === albumId)
    if (!a) return
    const maxNo = a.tracks.reduce((m, t) => Math.max(m, Number(t.trackNumber) || 0), 0)
    const first = a.tracks[0] || {}
    setAlbum({
      existing: true,
      albumId: a.albumId,
      name: a.albumName,
      artistName: a.artistName,
      genre: first.genre || '',
      releaseDate: a.releaseDate || '',
      description: '',
      category: CATEGORIES.includes(first.category) ? first.category : 'Music',
      cover: null,
      existingCoverURL: a.coverURL || null,
      existingCoverKey: (a.tracks.find(t => t.r2AlbumCoverKey) || {}).r2AlbumCoverKey || null,
      startNumber: Math.max(a.trackCount, maxNo) + 1,
      artistTouched: true,
    })
    applyAlbumArtist(false, a.artistName)
    toast.info(`New tracks will be added to “${a.albumName}”.`)
  }

  const onArtist = e => {
    const v = e.target.value
    setAlbum({ artistName: v, artistTouched: true })
    applyAlbumArtist(false, v)
  }

  const unpublishedCount = items.filter(it => PUBLISHABLE.includes(it.status)).length

  return (
    <section className="panel studio-album" aria-labelledby="studio-album-title">
      <div className="panel__head">
        <h2 className="panel__title" id="studio-album-title"><Disc3 size={18} aria-hidden="true" /> Album details</h2>
        {locked && <span className="badge"><Lock size={12} aria-hidden="true" /> Locked after submitting</span>}
      </div>

      <div className="segmented" role="group" aria-label="Album">
        <button type="button" className={`segmented__btn${!album.existing ? ' is-active' : ''}`} onClick={chooseNew} disabled={locked} aria-pressed={!album.existing}>
          <Plus size={14} aria-hidden="true" /> New album
        </button>
        <button
          type="button"
          className={`segmented__btn${album.existing ? ' is-active' : ''}`}
          onClick={() => { if (!albums && !loadingAlbums) loadAlbums() }}
          disabled={locked}
          aria-pressed={!!album.existing}
        >
          Add to an existing album
        </button>
      </div>

      {(albums || loadingAlbums || albumsError) && !locked && (
        <div className="studio-album__existing">
          {loadingAlbums && <p className="text-muted"><LoaderCircle size={14} className="spin" aria-hidden="true" /> Loading your albums…</p>}
          {albumsError && <p className="field-error">{albumsError} <button type="button" className="link-btn" onClick={loadAlbums}>Retry</button></p>}
          {albums && !albums.length && <p className="text-muted">You haven’t submitted an album yet — create a new one above.</p>}
          {albums && albums.length > 0 && (
            <div className="form-group">
              <label className="form-label" htmlFor="studio-existing">Your albums</label>
              <select id="studio-existing" className="form-input" value={album.existing ? album.albumId : ''} onChange={e => (e.target.value ? chooseExisting(e.target.value) : chooseNew())}>
                <option value="">Choose an album…</option>
                {albums.map(a => <option key={a.albumId} value={a.albumId}>{a.albumName} — {a.artistName} ({a.trackCount} track{a.trackCount === 1 ? '' : 's'})</option>)}
              </select>
            </div>
          )}
        </div>
      )}

      {album.existing ? (
        <div className="studio-album__summary">
          <Artwork src={album.existingCoverURL} alt="" className="studio-album__summary-art" priority />
          <div>
            <p className="studio-album__summary-name">{album.name}</p>
            <p className="text-muted">{album.artistName}{album.releaseDate ? ` · ${formatReleaseDate(album.releaseDate)}` : ''}</p>
            <p className="field-hint">Album name, artist and artwork are edited from the album page. New tracks use the album artwork.</p>
          </div>
        </div>
      ) : (
        <div className="studio-album__grid">
          <CoverPicker
            label="Album artwork"
            cover={album.cover}
            onPick={c => setAlbum({ cover: c })}
            onClear={() => setAlbum({ cover: null })}
            disabled={locked}
          />
          <div className="studio-album__fields">
            <div className="form-group">
              <label className="form-label" htmlFor="studio-album-name">Album name *</label>
              <input
                id="studio-album-name" className={`form-input${showErrors && errors.name ? ' is-invalid' : ''}`}
                value={album.name} onChange={e => setAlbum({ name: e.target.value })} maxLength={ALBUM_MAX}
                disabled={locked} placeholder="Album or EP title"
              />
              <FieldError error={errors.name} show={showErrors} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="studio-album-artist">Album artist *</label>
              <div className="input-with-action">
                <input
                  id="studio-album-artist" className={`form-input${showErrors && errors.artistName ? ' is-invalid' : ''}`}
                  value={album.artistName} onChange={onArtist} maxLength={ARTIST_MAX} disabled={locked}
                  placeholder="Main artist of the album" autoComplete="off"
                />
                {album.artistName.trim() && unpublishedCount > 0 && !locked && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyAlbumArtist(true, album.artistName)}>Apply to all tracks</button>
                )}
              </div>
              <FieldError error={errors.artistName} show={showErrors} />
              <p className="field-hint">Tracks use the album artist unless you change a track’s artist (e.g. for a feature).</p>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label" htmlFor="studio-album-date">Release date</label>
                <input
                  id="studio-album-date" className={`form-input${showErrors && errors.releaseDate ? ' is-invalid' : ''}`}
                  value={album.releaseDate} onChange={e => setAlbum({ releaseDate: e.target.value })}
                  placeholder="2025 or 2025-06-21" maxLength={10} disabled={locked}
                />
                <FieldError error={errors.releaseDate} show={showErrors} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="studio-album-genre">Genre</label>
                <input
                  id="studio-album-genre" className="form-input" value={album.genre} list="studio-genres"
                  onChange={e => setAlbum({ genre: e.target.value })} maxLength={GENRE_MAX} disabled={locked} placeholder="e.g. R&B"
                />
                <FieldError error={errors.genre} show={showErrors} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label" htmlFor="studio-album-cat">Category</label>
                <select id="studio-album-cat" className="form-input" value={album.category || 'Music'} onChange={e => setAlbum({ category: e.target.value })} disabled={locked}>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="studio-album-desc">Description</label>
              <textarea
                id="studio-album-desc" className="form-input" rows={2} value={album.description}
                onChange={e => setAlbum({ description: e.target.value })} maxLength={DESCRIPTION_MAX} disabled={locked}
                placeholder="Optional — shown on tracks without their own description"
              />
            </div>
          </div>
        </div>
      )}

      <div className="form-group form-group--narrow">
        <label className="form-label" htmlFor="studio-start-no">First track number</label>
        <input
          id="studio-start-no" type="number" min={1} max={999} className="form-input"
          value={album.startNumber} disabled={orderLocked}
          onChange={e => setAlbum({ startNumber: Math.max(1, Math.min(999, parseInt(e.target.value, 10) || 1)) })}
        />
        {orderLocked && <p className="field-hint">Track numbers are fixed once submitting starts.</p>}
      </div>
    </section>
  )
}

// ── page ─────────────────────────────────────────────────────────────────────

export default function StudioPage() {
  const { user, profile, loading } = useAuth()
  const { openAuth } = useUI()
  const toast = useToast()
  const studio = useStudio()
  const [params, setParams] = useSearchParams()
  const [dragging, setDragging] = useState(false)
  const [attempted, setAttempted] = useState(() => new Set())
  const [attemptAll, setAttemptAll] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const fileInput = useRef(null)
  const folderInput = useRef(null)
  const dragDepth = useRef(0)

  const { items, mode, album, rightsConfirmed, publishing } = studio

  // /submit?mode=album preselects album mode.
  useEffect(() => {
    const m = params.get('mode')
    if ((m === 'album' || m === 'singles') && !items.length) studio.setMode(m)
    if (m) { params.delete('mode'); setParams(params, { replace: true }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const view = params.get('view') === 'mine' ? 'mine' : 'submit'
  const setView = v => {
    const next = new URLSearchParams(params)
    if (v === 'mine') next.set('view', 'mine'); else next.delete('view')
    setParams(next, { replace: true })
  }

  const anyPublished = items.some(it => it.status === 'published' || it.status === 'publishing')
  const orderLocked = items.some(it => it.albumTrackNo)
  const trackNos = useMemo(
    () => (mode === 'album' ? trackNumberPreview(items, album.startNumber, album.lastTrackNo) : new Map()),
    [items, mode, album.startNumber, album.lastTrackNo],
  )

  const totals = useMemo(() => {
    let total = 0, sent = 0, uploaded = 0, counted = 0, active = 0, published = 0, failed = 0, ready = 0
    for (const it of items) {
      if (it.status === 'invalid' || it.status === 'cancelled') continue
      counted += 1
      const size = it.wavPlan ? it.wavPlan.size : (it.fileSize || 0) // what is actually uploaded
      total += size
      const done = ['uploaded', 'publishing', 'published', 'publish-failed'].includes(it.status)
      sent += done ? size : size * (it.progress || 0)
      if (done) uploaded += 1
      if (ACTIVE.includes(it.status)) active += 1
      if (it.status === 'published') published += 1
      if (it.status === 'failed') failed += 1
      if (PUBLISHABLE.includes(it.status)) ready += 1
    }
    return { total, sent, uploaded, counted, active, published, failed, ready }
  }, [items])

  // ── adding files ──
  const addIncoming = useCallback(async ({ files, folder }) => {
    let audio = files
    let cover = null
    if (folder) {
      audio = files.filter(isLikelyAudioFile)
      cover = files.find(isLikelyCoverImage) || null
      if (!audio.length) { toast.error('No audio files were found in that folder.'); return }
    }
    const known = new Set(items.filter(it => it.status !== 'cancelled').map(it => `${it.fileName}|${it.fileSize}`))
    const fresh = audio.filter(f => !known.has(`${f.name}|${f.size}`))
    const dupes = audio.length - fresh.length
    if (dupes) toast.info(`${dupes} file${dupes === 1 ? ' is' : 's are'} already in the list.`)
    if (!fresh.length) return
    if (folder && mode === 'singles' && !items.length && fresh.length > 1) {
      studio.setMode('album')
      toast.info('Folder added in Album mode. Switch to Singles if these aren’t one release.')
    }
    await studio.addFiles(fresh)
    if (cover && !album.existing && !album.cover) {
      try { studio.setAlbum({ cover: await prepareImage(cover) }) } catch { /* ignore unusable artwork */ }
    }
  }, [items, mode, album.existing, album.cover, studio, toast])

  const onPick = e => {
    const files = Array.from(e.target.files || [])
    const folder = e.target === folderInput.current
    e.target.value = ''
    if (files.length) addIncoming({ files, folder })
  }

  const onDrop = e => {
    e.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    filesFromDrop(e.dataTransfer).then(addIncoming).catch(() => toast.error('Those files could not be read.'))
  }
  const onDragEnter = e => { e.preventDefault(); dragDepth.current += 1; setDragging(true) }
  const onDragLeave = e => { e.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false) }
  const onDragOver = e => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy' }

  // ── publishing ──
  const scrollToFirstError = () => {
    setTimeout(() => {
      const el = document.querySelector('.studio .is-invalid, .studio .field-error')
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 50)
  }

  const attemptPublish = useCallback(async ids => {
    const targets = ids.map(id => items.find(x => x.id === id)).filter(it => it && PUBLISHABLE.includes(it.status))
    if (!targets.length) { toast.info('Nothing to submit yet.'); return }
    // A song whose file is still being read is checked once it has been read
    // (its tags can still fill in the title or artist) and is then submitted
    // automatically, so a big batch never has to wait for every file.
    const problems = targets
      .filter(it => it.status !== 'reading')
      .map(it => validateItemMeta(it.meta, mode))
      .filter(errs => Object.keys(errs).length > 0)
    const albumBad = mode === 'album' && Object.keys(validateAlbum(album)).length > 0
    // From now on these songs show what's wrong with them, also if a check after reading fails.
    setAttempted(prev => { const n = new Set(prev); targets.forEach(t => n.add(t.id)); return n })
    if (problems.length || albumBad || !rightsConfirmed) {
      if (albumBad) setAttemptAll(true)
      // Say which field, e.g. "fix the artist of 3 songs and the title of 1 song (marked in red)"
      const fixes = [['artistName', 'artist'], ['title', 'title'], ['genre', 'genre'], ['releaseDate', 'release date']]
        .map(([key, label]) => [label, problems.filter(e => e[key]).length])
        .filter(([, n]) => n > 0)
        .map(([label, n]) => `the ${label} of ${n} song${n === 1 ? '' : 's'}`)
      const parts = []
      if (albumBad) parts.push('complete the album details (marked in red)')
      if (fixes.length) parts.push(`fix ${fixes.length > 1 ? `${fixes.slice(0, -1).join(', ')} and ${fixes[fixes.length - 1]}` : fixes[0]} (marked in red)`)
      if (!rightsConfirmed) parts.push('confirm you have the rights to these songs')
      toast.error(`Before submitting: ${parts.join(', ')}.`)
      if (!rightsConfirmed && !problems.length && !albumBad) {
        const box = document.getElementById('studio-rights')
        if (box && box.scrollIntoView) box.scrollIntoView({ block: 'center', behavior: 'smooth' })
      } else {
        scrollToFirstError()
      }
      return
    }
    const waiting = targets.filter(it => ACTIVE.includes(it.status)).length
    const leftOut = targets.length > 1 ? items.filter(it => it.status === 'invalid').length : 0 // when submitting them all
    const count = await studio.publish(targets.map(t => t.id))
    if (count) toast.success(`Submitted ${count} song${count === 1 ? '' : 's'} — the station will review ${count === 1 ? 'it' : 'them'}.`)
    if (waiting || leftOut) {
      const later = waiting ? `${waiting} song${waiting === 1 ? '' : 's'} will be submitted automatically when ${waiting === 1 ? 'its upload finishes' : 'their uploads finish'}.` : ''
      const out = leftOut ? `${leftOut} file${leftOut === 1 ? ' can’t be uploaded and is' : 's can’t be uploaded and are'} left out.` : ''
      toast.info([later, out].filter(Boolean).join(' '))
    }
  }, [items, mode, album, rightsConfirmed, studio, toast])

  const publishAll = () => attemptPublish(items.filter(it => PUBLISHABLE.includes(it.status)).map(it => it.id))

  const doReset = async () => {
    setConfirmReset(false)
    await studio.reset()
    setAttempted(new Set())
    setAttemptAll(false)
  }

  // ── guards ──
  if (loading) {
    return <div className="page-center"><div className="spinner" aria-label="Loading" /></div>
  }

  if (!user) {
    return (
      <div className="page studio">
        <div className="empty-state">
          <CloudUpload size={40} className="text-accent" aria-hidden="true" />
          <h1 className="empty-state__title">Submit your music</h1>
          <p className="text-muted">Want your songs on ShadowVoltix FM? Create a free account and send them in — the station reviews every submission. Listening never needs an account.</p>
          <div className="empty-state__actions">
            <button type="button" className="btn btn-primary" onClick={() => openAuth('Create an account to submit your music.', { mode: 'signup' })}><CloudUpload size={16} /> Create an account</button>
            <button type="button" className="btn btn-secondary" onClick={() => openAuth('Sign in to submit your music.')}><LogIn size={16} /> Sign in</button>
          </div>
        </div>
      </div>
    )
  }

  if (profile && profile.disabled === true) {
    return (
      <div className="page studio">
        <div className="empty-state">
          <Ban size={40} className="text-danger" aria-hidden="true" />
          <h1 className="empty-state__title">Submissions unavailable</h1>
          <p className="text-muted">This account has been disabled by a moderator, so it can’t submit new songs. Contact the station if you think this is a mistake.</p>
        </div>
      </div>
    )
  }

  const allDone = items.length > 0 && totals.published > 0 && totals.ready === 0 && totals.failed === 0
  const pct = totals.total ? Math.round((totals.sent / totals.total) * 100) : 0
  const publishLabel = mode === 'album'
    ? (album.existing ? `Add ${totals.ready} track${totals.ready === 1 ? '' : 's'} to album` : `Submit album (${totals.ready} track${totals.ready === 1 ? '' : 's'})`)
    : `Submit ${totals.ready === 1 ? 'song' : `all ${totals.ready} songs`} for review`

  return (
    <div className="page studio">
      <header className="page-header studio__header">
        <div>
          <h1 className="page-title">Submit music</h1>
          <p className="page-subtitle">
            Send one song, a batch of singles or a whole album to ShadowVoltix FM. Every song is reviewed by the station before it goes on air.
            {' '}{SUPPORTED_AUDIO_LABEL}. Up to {formatBytes(MAX_AUDIO_BYTES)} per file (upload server limit; a bigger hi-res WAV is converted to CD quality to fit) — no length limit.
          </p>
        </div>
        {view === 'submit' && items.length > 0 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => (totals.ready > 0 ? setConfirmReset(true) : doReset())}
            disabled={publishing}
          >
            <Trash2 size={14} /> {allDone ? 'Start a new submission' : 'Start over'}
          </button>
        )}
      </header>

      <div className="segmented studio__view" role="tablist" aria-label="Submit or review your songs">
        <button type="button" role="tab" aria-selected={view === 'submit'} className={`segmented__btn${view === 'submit' ? ' is-active' : ''}`} onClick={() => setView('submit')}>
          <CloudUpload size={15} aria-hidden="true" /> Submit
        </button>
        <button type="button" role="tab" aria-selected={view === 'mine'} className={`segmented__btn${view === 'mine' ? ' is-active' : ''}`} onClick={() => setView('mine')}>
          <ListMusic size={15} aria-hidden="true" /> My submissions
        </button>
      </div>

      {view === 'mine' ? <MySubmissions /> : (<>

      <div className="segmented studio__mode" role="group" aria-label="Upload type">
        <button type="button" className={`segmented__btn${mode === 'singles' ? ' is-active' : ''}`} onClick={() => studio.setMode('singles')} disabled={anyPublished} aria-pressed={mode === 'singles'}>
          <Music2 size={15} aria-hidden="true" /> Singles
        </button>
        <button type="button" className={`segmented__btn${mode === 'album' ? ' is-active' : ''}`} onClick={() => studio.setMode('album')} disabled={anyPublished} aria-pressed={mode === 'album'}>
          <Disc3 size={15} aria-hidden="true" /> Album / EP
        </button>
      </div>
      {mode === 'singles' && items.length >= 3 && !anyPublished && (
        <p className="notice notice--info"><Info size={14} aria-hidden="true" /> Uploading a whole album? Switch to <button type="button" className="link-btn" onClick={() => studio.setMode('album')}>Album mode</button> to share artwork, artist and track order.</p>
      )}

      {mode === 'album' && (
        <AlbumPanel
          album={album}
          setAlbum={studio.setAlbum}
          applyAlbumArtist={studio.applyAlbumArtist}
          showErrors={attemptAll}
          locked={anyPublished}
          orderLocked={orderLocked}
          user={user}
          items={items}
        />
      )}

      <div
        className={`studio-drop${dragging ? ' is-dragging' : ''}${items.length ? ' is-compact' : ''}`}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        <CloudUpload size={items.length ? 22 : 36} className="studio-drop__icon" aria-hidden="true" />
        <div className="studio-drop__text">
          <p className="studio-drop__title">{items.length ? 'Add more files' : (mode === 'album' ? 'Drop your album’s audio files here' : 'Drop your songs here')}</p>
          <p className="text-muted">Select several files at once{canPickFolders ? ', or a whole folder' : ''}.</p>
        </div>
        <div className="studio-drop__actions">
          <button type="button" className="btn btn-primary" onClick={() => fileInput.current && fileInput.current.click()}>
            <Plus size={16} /> Choose files
          </button>
          {canPickFolders && (
            <button type="button" className="btn btn-secondary" onClick={() => folderInput.current && folderInput.current.click()}>
              <FolderOpen size={16} /> Choose folder
            </button>
          )}
        </div>
        <input ref={fileInput} type="file" accept={AUDIO_ACCEPT} multiple onChange={onPick} hidden />
        {canPickFolders && (
          <input
            ref={el => { folderInput.current = el; if (el) { el.setAttribute('webkitdirectory', ''); el.setAttribute('directory', '') } }}
            type="file" multiple onChange={onPick} hidden
          />
        )}
      </div>

      {items.length > 0 && (
        <section className="studio-overall" aria-label="Upload progress">
          <div className="studio-overall__row">
            <span>
              {totals.uploaded} of {totals.counted} uploaded
              {totals.published ? ` · ${totals.published} published` : ''}
              {totals.failed ? ` · ${totals.failed} failed` : ''}
            </span>
            <span className="text-muted">{formatBytes(totals.sent)} / {formatBytes(totals.total)}</span>
          </div>
          <div className="studio-overall__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div className="studio-overall__fill" style={{ width: `${pct}%` }} />
          </div>
          {totals.active > 0 && <p className="field-hint">Uploads keep going while you listen to the radio. Keep this tab open until everything is submitted.</p>}
        </section>
      )}

      {items.length > 0 && (
        <ol className="studio-list">
          {items.map((it, i) => (
            <StudioItem
              key={it.id}
              item={it}
              mode={mode}
              trackNo={trackNos.get(it.id) || ''}
              showErrors={(attemptAll || attempted.has(it.id)) && it.status !== 'reading'}
              orderLocked={orderLocked}
              isFirst={i === 0}
              isLast={i === items.length - 1}
              albumArtist={mode === 'album' ? album.artistName : ''}
              onMeta={studio.setMeta}
              onCover={studio.setItemCover}
              onCancel={studio.cancelItem}
              onRetry={studio.retryItem}
              onRemove={studio.removeItem}
              onMove={studio.moveItem}
              onPublish={attemptPublish}
              onAutoPublish={studio.setAutoPublish}
            />
          ))}
        </ol>
      )}

      {items.length > 0 && totals.ready > 0 && (
        <section className="panel studio-publish">
          <label className={`studio-rights${!rightsConfirmed && (attemptAll || attempted.size) ? ' is-invalid' : ''}`} id="studio-rights">
            <input type="checkbox" checked={rightsConfirmed} onChange={e => studio.setRights(e.target.checked)} />
            <span>
              <ShieldCheck size={15} className="text-accent" aria-hidden="true" />{' '}
              I confirm that I own or control the rights to these recordings, their artwork and lyrics (or have permission from
              the rights holders), and that playing them on ShadowVoltix FM does not infringe anyone’s copyright or other rights.
            </span>
          </label>
          <div className="studio-publish__actions">
            <button type="button" className="btn btn-primary" onClick={publishAll} disabled={publishing}>
              {publishing ? <LoaderCircle size={16} className="spin" /> : <Send size={16} />} {publishLabel}
            </button>
            {totals.active > 0 && <span className="field-hint">Songs still uploading will be submitted as soon as they finish.</span>}
          </div>
        </section>
      )}

      {allDone && (
        <section className="panel studio-done">
          <CircleCheck size={28} className="text-success" aria-hidden="true" />
          <div>
            <h2 className="panel__title">Submitted {totals.published} song{totals.published === 1 ? '' : 's'} for review</h2>
            <p className="text-muted">The station reviews every submission. You’ll get a message under “My submissions” when a song goes on air.</p>
            <div className="studio-done__actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setView('mine')}><ListMusic size={14} /> See my submissions</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={doReset}><Plus size={14} /> Submit more</button>
            </div>
          </div>
        </section>
      )}

      {!items.length && (
        <ul className="studio-tips">
          <li><CircleCheck size={14} className="text-success" aria-hidden="true" /> Title and artist are filled in from your files’ tags when available — check them before submitting. They’re shown on the radio’s display.</li>
          <li><CircleCheck size={14} className="text-success" aria-hidden="true" /> Album mode shares one artwork, artist and release date across all tracks, in the order you choose.</li>
          <li><CircleCheck size={14} className="text-success" aria-hidden="true" /> Each file uploads separately, so one failure never stops the rest — retry or cancel any file.</li>
        </ul>
      )}

      <datalist id="studio-genres">
        {GENRE_SUGGESTIONS.map(g => <option key={g} value={g} />)}
      </datalist>
      </>)}

      {confirmReset && (
        <ConfirmModal
          title="Start over?"
          message={`${totals.ready} song${totals.ready === 1 ? ' hasn’t' : 's haven’t'} been submitted yet. Starting over cancels them and removes their uploaded files. Songs already submitted are not affected.`}
          confirmLabel="Start over"
          onConfirm={doReset}
          onCancel={() => setConfirmReset(false)}
        />
      )}
    </div>
  )
}
