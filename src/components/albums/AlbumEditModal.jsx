import { useEffect, useMemo, useState } from 'react'
import { doc, writeBatch } from 'firebase/firestore'
import { X, ChevronUp, ChevronDown, ImagePlus, LoaderCircle } from 'lucide-react'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { uploadFile } from '../../services/upload'
import { deleteR2File } from '../../utils/deleteAudioPost'
import { invalidateCatalog } from '../../services/catalog'
import { prepareImage, IMAGE_ACCEPT } from '../../utils/media'
import { cleanText } from '../../utils/sanitize'
import { validateAlbumName, validateArtistName, validateGenre, validateReleaseDate, normalizeReleaseDate } from '../../utils/validation'
import { getArtistName } from '../../utils/tracks'
import { ALBUM_MAX, ARTIST_MAX, GENRE_MAX, GENRE_SUGGESTIONS } from '../../config/constants'

/**
 * Owner-only album editor. An album is the set of the owner's tracks that
 * share an albumId, so saving updates those track documents in one batch
 * (the existing rules already let an owner update their own tracks).
 */
export default function AlbumEditModal({ album, tracks, onClose, onSaved }) {
  const { user } = useAuth()
  const toast = useToast()
  const own = useMemo(() => tracks.filter(t => user && t.uid === user.uid), [tracks, user])
  const [name, setName] = useState(album.albumName || '')
  const [artist, setArtist] = useState(album.artistName || '')
  const [releaseDate, setReleaseDate] = useState(album.releaseDate || '')
  const [genre, setGenre] = useState((own[0] && own[0].genre) || '')
  const [order, setOrder] = useState(own)
  const [cover, setCover] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!cover) { setPreview(null); return undefined }
    const u = URL.createObjectURL(cover.blob)
    setPreview(u)
    return () => URL.revokeObjectURL(u)
  }, [cover])

  const move = (i, dir) => {
    const j = i + dir
    if (j < 0 || j >= order.length) return
    const next = order.slice()
    const t = next[i]; next[i] = next[j]; next[j] = t
    setOrder(next)
  }

  const pickCover = async e => {
    const f = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!f) return
    setPreparing(true)
    try { setCover(await prepareImage(f)) } catch (err) { toast.error(err.message) } finally { setPreparing(false) }
  }

  async function save(e) {
    e.preventDefault()
    const errs = {}
    const n = validateAlbumName(name, { required: true }); if (n) errs.name = n
    const a = validateArtistName(artist); if (a) errs.artist = a.replace('Artist name', 'Album artist')
    const g = validateGenre(genre); if (g) errs.genre = g
    const d = validateReleaseDate(normalizeReleaseDate(releaseDate)); if (d) errs.releaseDate = d
    setErrors(errs)
    if (Object.keys(errs).length) return
    if (!user || !order.length) return

    setBusy(true)
    let newCover = null
    try {
      const oldAlbumArtist = album.artistName || ''
      const oldGenre = (own[0] && own[0].genre) || ''
      const oldCoverURL = album.coverURL || null
      const oldCoverKey = (own.find(t => t.r2AlbumCoverKey) || {}).r2AlbumCoverKey || null

      if (cover) {
        newCover = await uploadFile(cover.blob, `covers/${user.uid}/${album.albumId}/album-cover-${Date.now()}.${cover.ext}`, {
          contentType: cover.mime, userId: user.uid,
        })
      }

      const cleanName = cleanText(name, ALBUM_MAX)
      const cleanArtist = cleanText(artist, ARTIST_MAX)
      const cleanGenre = cleanText(genre, GENRE_MAX)
      const date = normalizeReleaseDate(releaseDate)
      const batch = writeBatch(db)
      order.forEach((t, i) => {
        const patch = { albumName: cleanName, albumArtist: cleanArtist, releaseDate: date, trackNumber: i + 1 }
        // Tracks credited to the album artist follow the new name; featured artists keep theirs.
        if (!t.artistName || getArtistName(t) === oldAlbumArtist) patch.artistName = cleanArtist
        if (!t.genre || t.genre === oldGenre) patch.genre = cleanGenre
        if (newCover) {
          // Tracks that showed the album artwork switch to the new one; tracks with their own cover keep it.
          const usesAlbumCover = !t.r2CoverKey || t.coverURL === oldCoverURL
          if (usesAlbumCover) patch.coverURL = newCover.url
          patch.r2AlbumCoverKey = newCover.key
        }
        batch.update(doc(db, 'audioPosts', t.id), patch)
      })
      await batch.commit()
      if (newCover && oldCoverKey && oldCoverKey !== newCover.key) deleteR2File(oldCoverKey)
      invalidateCatalog()
      toast.success('Album updated.')
      if (onSaved) onSaved()
      onClose()
    } catch (err) {
      console.error('[AlbumEdit] save failed', err)
      if (newCover && newCover.key) deleteR2File(newCover.key)
      toast.error(err && err.code === 'permission-denied' ? 'You can only edit your own album.' : ((err && err.message) || 'Could not save the album.'))
      setBusy(false)
    }
  }

  return (
    <div className="modal-overlay center" onClick={e => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal modal--wide" role="dialog" aria-modal="true" aria-label="Edit album">
        <div className="modal-header">
          <h3 className="sheet__title">Edit album</h3>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} disabled={busy} aria-label="Close"><X size={18} /></button>
        </div>
        <form className="modal-body" onSubmit={save}>
          <div className="edit-cover">
            <label className="edit-cover__pick">
              {preview || album.coverURL
                ? <img src={preview || album.coverURL} alt="" />
                : <span className="edit-cover__empty"><ImagePlus size={22} aria-hidden="true" /> Artwork</span>}
              {preparing && <span className="cover-picker__busy"><LoaderCircle size={18} className="spin" /></span>}
              <input type="file" accept={IMAGE_ACCEPT} onChange={pickCover} hidden disabled={busy} />
            </label>
            <p className="field-hint">Tap the artwork to replace it. Large images are resized automatically.</p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="ae-name">Album name *</label>
            <input id="ae-name" className={`form-input${errors.name ? ' is-invalid' : ''}`} value={name} onChange={e => setName(e.target.value)} maxLength={ALBUM_MAX} />
            {errors.name && <p className="field-error">{errors.name}</p>}
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="ae-artist">Album artist *</label>
            <input id="ae-artist" className={`form-input${errors.artist ? ' is-invalid' : ''}`} value={artist} onChange={e => setArtist(e.target.value)} maxLength={ARTIST_MAX} />
            {errors.artist && <p className="field-error">{errors.artist}</p>}
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="ae-date">Release date</label>
              <input id="ae-date" className={`form-input${errors.releaseDate ? ' is-invalid' : ''}`} value={releaseDate} onChange={e => setReleaseDate(e.target.value)} placeholder="2025 or 2025-06-21" maxLength={10} />
              {errors.releaseDate && <p className="field-error">{errors.releaseDate}</p>}
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ae-genre">Genre</label>
              <input id="ae-genre" className="form-input" value={genre} onChange={e => setGenre(e.target.value)} maxLength={GENRE_MAX} list="ae-genres" />
              {errors.genre && <p className="field-error">{errors.genre}</p>}
              <datalist id="ae-genres">{GENRE_SUGGESTIONS.map(x => <option key={x} value={x} />)}</datalist>
            </div>
          </div>

          <div className="form-group">
            <span className="form-label">Track order</span>
            <ol className="reorder-list">
              {order.map((t, i) => (
                <li key={t.id} className="reorder-list__item">
                  <span className="reorder-list__no">{i + 1}</span>
                  <span className="reorder-list__title truncate">{t.title}</span>
                  <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => move(i, -1)} disabled={i === 0 || busy} aria-label={`Move ${t.title} up`}><ChevronUp size={16} /></button>
                  <button type="button" className="btn btn-icon btn-ghost btn-sm" onClick={() => move(i, 1)} disabled={i === order.length - 1 || busy} aria-label={`Move ${t.title} down`}><ChevronDown size={16} /></button>
                </li>
              ))}
            </ol>
          </div>

          <button type="submit" className="btn btn-primary w-full" disabled={busy || preparing}>
            {busy ? <LoaderCircle size={16} className="spin" /> : null} Save album
          </button>
        </form>
      </div>
    </div>
  )
}
