import { useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { updateProfile } from 'firebase/auth'
import { db, auth } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { X, Camera } from 'lucide-react'

const WORKER_URL = 'https://shadow-nexus-dj-upload.nthntjrn.workers.dev'

async function uploadAvatarToR2(file, userId) {
  const ext = file.name.split('.').pop().toLowerCase()
  const key = `avatars/${userId}/profile.${ext}`
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30000)
  try {
    const res = await fetch(`${WORKER_URL}/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': file.type, 'X-User-Id': userId },
      body: file,
      signal: controller.signal
    })
    clearTimeout(timeout)
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err.error || `Upload failed (${res.status})`)
    }
    const data = await res.json()
    return data.url
  } catch (err) {
    clearTimeout(timeout)
    throw err
  }
}

export default function EditProfileModal({ profile, onClose }) {
  const { user } = useAuth()
  const toast = useToast()
  const [displayName, setDisplayName] = useState(profile?.displayName || '')
  const [bio, setBio] = useState(profile?.bio || '')
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [loading, setLoading] = useState(false)

  function handlePhotoSelect(e) {
    const file = e.target.files[0]
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error('Please select an image file.'); return }
    if (file.size > 5 * 1024 * 1024) { toast.error('Image must be under 5 MB.'); return }
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
  }

  async function handleSave(e) {
    e.preventDefault()
    if (!displayName.trim()) { toast.error('Display name is required.'); return }
    if (displayName.trim().length < 2) { toast.error('Display name must be at least 2 characters.'); return }
    setLoading(true)
    try {
      let photoURL = profile?.photoURL || null

      if (photoFile) {
        photoURL = await uploadAvatarToR2(photoFile, user.uid)
      }

      const updates = {
        displayName: displayName.trim(),
        bio: bio.trim().slice(0, 200),
        photoURL
      }

      await updateDoc(doc(db, 'users', user.uid), updates)
      await updateProfile(auth.currentUser, { displayName: displayName.trim(), photoURL: photoURL || undefined })

      toast.success('Profile updated!')
      onClose()
    } catch (err) {
      toast.error('Failed to update profile. Try again.')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-overlay center" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '0.95rem', letterSpacing: '0.08em' }}>Edit Profile</h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="modal-body">
          <form onSubmit={handleSave}>
            {/* Avatar */}
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
              <div style={{ position: 'relative' }}>
                <img
                  src={photoPreview || profile?.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName||'U')}&background=1a1a2e&color=00aaff&bold=true&size=80`}
                  className="avatar avatar-xl"
                  alt="Avatar"
                  style={{ border: '3px solid var(--neon-blue)' }}
                />
                <label
                  htmlFor="avatar-upload"
                  style={{
                    position: 'absolute', bottom: 2, right: 2,
                    width: 28, height: 28, borderRadius: '50%',
                    background: 'var(--neon-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', border: '2px solid var(--bg-primary)'
                  }}
                >
                  <Camera size={14} color="#fff" />
                </label>
                <input id="avatar-upload" type="file" accept="image/*" style={{ display: 'none' }} onChange={handlePhotoSelect} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                maxLength={40}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Bio</label>
              <textarea
                value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder="Tell the community about yourself…"
                rows={3}
                maxLength={200}
              />
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{bio.length}/200</span>
            </div>

            <button className="btn btn-primary w-full" type="submit" disabled={loading}>
              {loading ? <span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'Save Changes'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
