import { useRef, useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { X, ImagePlus, Save } from 'lucide-react'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { cleanText, cleanMultiline, parseTags } from '../../utils/sanitize'
import { validateTitle, validateArtistName, validateGenre, validateReleaseDate, normalizeReleaseDate } from '../../utils/validation'
import { prepareImage, IMAGE_ACCEPT } from '../../utils/media'
import { uploadFile } from '../../services/upload'
import { deleteR2File } from '../../utils/deleteAudioPost'
import { invalidateCatalog } from '../../services/catalog'
import {
  CATEGORIES, TITLE_MAX, ARTIST_MAX, GENRE_MAX, DESCRIPTION_MAX, GENRE_SUGGESTIONS,
} from '../../config/constants'
import Artwork from '../common/Artwork'

/** Owner-only editor for a published song (writes only fields of that one audioPosts doc). */
export default function EditTrackModal({ track, onClose, onSaved }) {
  const { user } = useAuth()
  const toast = useToast()
  const coverInput = useRef(null)
  const [form, setForm] = useState({
    title: track.title || '',
    artistName: track.artistName || track.creatorName || '',
    genre: track.genre || '',
    releaseDate: track.releaseDate || '',
    category: track.category || 'Music',
    description: track.description || '',
    tags: Array.isArray(track.tags) ? track.tags.join(', ') : '',
    trackNumber: track.trackNumber || '',
  })
  const [cover, setCover] = useState(null) // { blob, mime, ext, preview }
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))

  async function pickCover(file) {
    if (!file) return
    try {
      const img = await prepareImage(file)
      setCover({ ...img, preview: URL.createObjectURL(img.blob) })
    } catch (err) {
      toast.error(err.message)
    }
  }

  async function handleSave(e) {
    e.preventDefault()
    const next = {
      title: validateTitle(form.title),
      artistName: validateArtistName(form.artistName),
      genre: validateGenre(form.genre),
      releaseDate: validateReleaseDate(normalizeReleaseDate(form.releaseDate)),
    }
    Object.keys(next).forEach(k => { if (!next[k]) delete next[k] })
    setErrors(next)
    if (Object.keys(next).length) return
    if (!user || user.uid !== track.uid) { toast.error('Only the uploader can edit this song.'); return }

    setSaving(true)
    try {
      const patch = {
        title: cleanText(form.title, TITLE_MAX),
        artistName: cleanText(form.artistName, ARTIST_MAX),
        genre: cleanText(form.genre, GENRE_MAX),
        releaseDate: normalizeReleaseDate(form.releaseDate),
        category: CATEGORIES.includes(form.category) ? form.category : 'Other',
        description: cleanMultiline(form.description, DESCRIPTION_MAX),
        tags: parseTags(form.tags),
      }
      if (track.albumId) {
        const n = parseInt(form.trackNumber, 10)
        patch.trackNumber = n > 0 && n < 1000 ? n : (track.trackNumber || null)
      }
      let oldCoverKey = null
      if (cover) {
        const key = `covers/${user.uid}/${track.id}/cover-${Date.now()}.${cover.ext}`
        const res = await uploadFile(cover.blob, key, { contentType: cover.mime, userId: user.uid })
        patch.coverURL = res.url
        patch.r2CoverKey = res.key
        oldCoverKey = track.r2CoverKey || null
      }
      await updateDoc(doc(db, 'audioPosts', track.id), patch)
      if (oldCoverKey && oldCoverKey !== patch.r2CoverKey) deleteR2File(oldCoverKey)
      invalidateCatalog()
      toast.success('Song updated.')
      if (onSaved) onSaved({ ...track, ...patch })
    } catch (err) {
      console.error('[EditTrackModal]', err)
      toast.error(err.code === 'permission-denied' ? 'You do not have permission to edit this song.' : (err.message || 'Could not save changes.'))
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && !saving && onClose()}>
      <div className="modal sheet" role="dialog" aria-modal="true" aria-label="Edit song">
        <div className="modal-header">
          <h3 className="sheet__title">Edit song</h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose} disabled={saving} aria-label="Close"><X size={18} /></button>
        </div>
        <form className="modal-body" onSubmit={handleSave} noValidate>
          <div className="edit-cover">
            <Artwork src={cover ? cover.preview : track.coverURL} size={84} priority />
            <div>
              <button type="button" className="btn btn-ghost" onClick={() => coverInput.current && coverInput.current.click()}>
                <ImagePlus size={14} /> {track.coverURL || cover ? 'Replace artwork' : 'Add artwork'}
              </button>
              {track.albumId && <p className="field-hint">Changes the artwork for this song only. Edit the album to change album art.</p>}
            </div>
            <input ref={coverInput} type="file" accept={IMAGE_ACCEPT} hidden onChange={e => { pickCover(e.target.files[0]); e.target.value = '' }} />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="et-title">Song title *</label>
            <input id="et-title" value={form.title} onChange={set('title')} maxLength={TITLE_MAX} aria-invalid={!!errors.title} />
            {errors.title && <p className="form-error">{errors.title}</p>}
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="et-artist">Artist name *</label>
            <input id="et-artist" value={form.artistName} onChange={set('artistName')} maxLength={ARTIST_MAX} aria-invalid={!!errors.artistName} />
            {errors.artistName && <p className="form-error">{errors.artistName}</p>}
          </div>
          {track.albumId && (
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Album</label>
                <input value={track.albumName || ''} disabled />
              </div>
              <div className="form-group form-group--narrow">
                <label className="form-label" htmlFor="et-no">Track #</label>
                <input id="et-no" type="number" inputMode="numeric" min={1} max={999} value={form.trackNumber} onChange={set('trackNumber')} />
              </div>
            </div>
          )}
          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="et-genre">Genre</label>
              <input id="et-genre" list="et-genres" value={form.genre} onChange={set('genre')} maxLength={GENRE_MAX} />
              <datalist id="et-genres">{GENRE_SUGGESTIONS.map(g => <option key={g} value={g} />)}</datalist>
              {errors.genre && <p className="form-error">{errors.genre}</p>}
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="et-date">Release date</label>
              <input id="et-date" value={form.releaseDate} onChange={set('releaseDate')} placeholder="YYYY-MM-DD" inputMode="numeric" />
              {errors.releaseDate && <p className="form-error">{errors.releaseDate}</p>}
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="et-cat">Category</label>
            <select id="et-cat" value={form.category} onChange={set('category')}>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="et-desc">Description</label>
            <textarea id="et-desc" rows={3} value={form.description} onChange={set('description')} maxLength={DESCRIPTION_MAX} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="et-tags">Tags (comma separated)</label>
            <input id="et-tags" value={form.tags} onChange={set('tags')} maxLength={200} />
          </div>
          <button type="submit" className="btn btn-primary w-full" disabled={saving}>
            {saving ? <span className="spinner spinner--sm" /> : <><Save size={14} /> Save changes</>}
          </button>
        </form>
      </div>
    </div>
  )
}
