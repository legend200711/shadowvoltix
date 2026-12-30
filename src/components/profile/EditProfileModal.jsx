import { useEffect, useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { updateProfile } from 'firebase/auth'
import { db, auth } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { X, Camera } from 'lucide-react'
import Avatar from '../common/Avatar'
import { uploadFile } from '../../services/upload'
import { deleteR2File } from '../../utils/deleteAudioPost'
import { invalidateCatalog } from '../../services/catalog'
import { prepareImage, IMAGE_ACCEPT } from '../../utils/media'
import { cleanText, cleanMultiline } from '../../utils/sanitize'
import { validateArtistName } from '../../utils/validation'
import { ARTIST_MAX, BIO_MAX } from '../../config/constants'

const NAME_MAX = 40

/** R2 key of an avatar we uploaded earlier (so it can be removed when replaced). */
function ownAvatarKey(url, uid) {
  try {
    const key = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''))
    return key.indexOf(`avatars/${uid}/`) === 0 ? key : null
  } catch {
    return null
  }
}

export default function EditProfileModal({ profile, onClose }) {
  const { user } = useAuth()
  const toast = useToast()
  const [displayName, setDisplayName] = useState(profile?.displayName || '')
  const [artistName, setArtistName] = useState(profile?.artistName || '')
  const [bio, setBio] = useState(profile?.bio || '')
  const [photo, setPhoto] = useState(null) // prepared image { blob, mime, ext }
  const [photoPreview, setPhotoPreview] = useState(null)
  const [preparing, setPreparing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!photo) { setPhotoPreview(null); return undefined }
    const u = URL.createObjectURL(photo.blob)
    setPhotoPreview(u)
    return () => URL.revokeObjectURL(u)
  }, [photo])

  async function handlePhotoSelect(e) {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!file) return
    setPreparing(true)
    try {
      // Square-ish avatars never need more than 512px; this keeps profile pages light.
      setPhoto(await prepareImage(file, { maxSize: 512, keepUnder: 200 * 1024 }))
    } catch (err) {
      toast.error(err.message || 'Please select an image file.')
    } finally {
      setPreparing(false)
    }
  }

  async function handleSave(e) {
    e.preventDefault()
    const name = cleanText(displayName, NAME_MAX)
    const artist = cleanText(artistName, ARTIST_MAX)
    const errs = {}
    if (!name) errs.displayName = 'Display name is required.'
    else if (name.length < 2) errs.displayName = 'Display name must be at least 2 characters.'
    if (artist) {
      const a = validateArtistName(artist)
      if (a) errs.artistName = a
    }
    setErrors(errs)
    if (Object.keys(errs).length) return

    setLoading(true)
    let uploaded = null
    try {
      let photoURL = profile?.photoURL || null
      if (photo) {
        uploaded = await uploadFile(photo.blob, `avatars/${user.uid}/profile-${Date.now()}.${photo.ext}`, {
          contentType: photo.mime, userId: user.uid,
        })
        photoURL = uploaded.url
      }

      const updates = {
        displayName: name,
        artistName: artist,
        bio: cleanMultiline(bio, BIO_MAX),
        photoURL,
      }

      await updateDoc(doc(db, 'users', user.uid), updates)
      await updateProfile(auth.currentUser, { displayName: name, photoURL: photoURL || undefined }).catch(() => {})

      // Remove the previous avatar file once the new one is saved.
      if (uploaded && profile?.photoURL) {
        const oldKey = ownAvatarKey(profile.photoURL, user.uid)
        if (oldKey && oldKey !== uploaded.key) deleteR2File(oldKey)
      }
      invalidateCatalog(`user:${user.uid}`)
      invalidateCatalog('artists')

      toast.success('Profile updated!')
      onClose()
    } catch (err) {
      console.error(err)
      if (uploaded && uploaded.key) deleteR2File(uploaded.key)
      toast.error(err && err.message && !err.code ? err.message : 'Failed to update profile. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-overlay center" onClick={e => e.target === e.currentTarget && !loading && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Edit profile">
        <div className="modal-header">
          <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '0.95rem', letterSpacing: '0.08em' }}>Edit Profile</h3>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">
          <form onSubmit={handleSave}>
            {/* Avatar */}
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
              <div style={{ position: 'relative' }}>
                {photoPreview
                  ? <img src={photoPreview} className="avatar avatar-xl" alt="New profile picture" style={{ border: '3px solid var(--neon-blue)' }} />
                  : <Avatar src={profile?.photoURL} name={artistName || displayName} size={80} priority className="avatar-xl avatar--ring" />}
                <label
                  htmlFor="avatar-upload"
                  className="avatar-edit-btn"
                  aria-label="Change profile picture"
                >
                  {preparing ? <span className="spinner spinner--sm" /> : <Camera size={14} color="#fff" />}
                </label>
                <input id="avatar-upload" type="file" accept={IMAGE_ACCEPT} style={{ display: 'none' }} onChange={handlePhotoSelect} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="ep-name">Display Name</label>
              <input id="ep-name" type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={NAME_MAX} required />
              {errors.displayName && <p className="field-error">{errors.displayName}</p>}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="ep-artist">Artist name</label>
              <input
                id="ep-artist" type="text" value={artistName} onChange={e => setArtistName(e.target.value)} maxLength={ARTIST_MAX}
                placeholder="The name your music is released under"
              />
              <p className="field-hint">Shown as the title of your artist page and pre-filled when you upload. Leave empty to use your display name.</p>
              {errors.artistName && <p className="field-error">{errors.artistName}</p>}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="ep-bio">Bio</label>
              <textarea
                id="ep-bio"
                value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder="Tell listeners about yourself and your music…"
                rows={3}
                maxLength={BIO_MAX}
              />
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{bio.length}/{BIO_MAX}</span>
            </div>

            <button className="btn btn-primary w-full" type="submit" disabled={loading || preparing}>
              {loading ? <span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'Save Changes'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
