import { useState, useRef } from 'react'
import { collection, addDoc, doc, updateDoc, increment, serverTimestamp } from 'firebase/firestore'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { X, Upload, Music, Image as ImageIcon } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'

const CATEGORIES = ['Music', 'Beats', 'Remix', 'DJ Mixes', 'Instrumental', 'Funny', 'Comedy', 'Voice', 'Sound Effects', 'Podcast', 'Other']
const MAX_DURATION_SECONDS = 8 * 60   // 8 minutes
const MAX_AUDIO_SIZE = 50 * 1024 * 1024  // 50 MB
const MAX_IMAGE_SIZE = 5 * 1024 * 1024   // 5 MB
const ALLOWED_AUDIO_TYPES = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/webm']
const WORKER_URL = 'https://shadow-nexus-dj-upload.nthntjrn.workers.dev'

async function uploadToR2(file, key, userId, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', `${WORKER_URL}/${key}`)
    xhr.setRequestHeader('Content-Type', file.type)
    xhr.setRequestHeader('X-User-Id', userId)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText)
          resolve(data.url)
        } catch {
          reject(new Error('Invalid response from upload server.'))
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText)
          reject(new Error(err.error || `Upload failed (${xhr.status})`))
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`))
        }
      }
    }
    xhr.onerror = () => reject(new Error('Network error during upload.'))
    xhr.send(file)
  })
}

export default function UploadModal({ onClose }) {
  const { user, profile } = useAuth()
  const toast = useToast()

  const [stage, setStage] = useState('pick')   // pick | info | uploading | done
  const [audioFile, setAudioFile] = useState(null)
  const [audioMeta, setAudioMeta] = useState(null)
  const [coverFile, setCoverFile] = useState(null)
  const [coverPreview, setCoverPreview] = useState(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('Music')
  const [tags, setTags] = useState('')
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadStatus, setUploadStatus] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const audioInputRef = useRef()
  const coverInputRef = useRef()

  function validateAudio(file) {
    if (!file) return 'No file selected.'
    const mimeOk = ALLOWED_AUDIO_TYPES.includes(file.type) || file.type.startsWith('audio/')
    if (!mimeOk) return `Unsupported file type (${file.type || 'unknown'}). Please use MP3, WAV, M4A, AAC, OGG, or WebM.`
    if (file.size > MAX_AUDIO_SIZE) return `File too large (${(file.size/1024/1024).toFixed(1)} MB). Maximum is 50 MB.`
    return null
  }

  function handleAudioSelect(file) {
    const err = validateAudio(file)
    if (err) { toast.error(err); return }

    const url = URL.createObjectURL(file)
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url)
      if (audio.duration > MAX_DURATION_SECONDS) {
        toast.error(`Audio is ${Math.floor(audio.duration/60)}m ${Math.floor(audio.duration%60)}s — maximum is 8 minutes.`)
        return
      }
      if (!isFinite(audio.duration) || audio.duration <= 0) {
        toast.error('Could not read audio duration. Please try a different file.')
        return
      }
      setAudioMeta({ duration: audio.duration, size: file.size })
      setAudioFile(file)
      if (!title) {
        const name = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ')
        setTitle(name.charAt(0).toUpperCase() + name.slice(1))
      }
      setStage('info')
    }
    audio.onerror = () => {
      URL.revokeObjectURL(url)
      toast.error('Invalid or corrupted audio file. Please try a different file.')
    }
    audio.src = url
  }

  function handleCoverSelect(file) {
    if (!file.type.startsWith('image/')) { toast.error('Cover must be an image file.'); return }
    if (file.size > MAX_IMAGE_SIZE) { toast.error('Cover image must be under 5 MB.'); return }
    setCoverFile(file)
    setCoverPreview(URL.createObjectURL(file))
  }

  async function handlePublish() {
    if (!user) { toast.error('You must be signed in to upload.'); return }
    if (!title.trim()) { toast.error('Please enter a title.'); return }
    if (title.trim().length < 2) { toast.error('Title must be at least 2 characters.'); return }

    setStage('uploading')
    setUploadStatus('Uploading...')
    setUploadProgress(0)

    try {
      const audioId = uuidv4()
      const ext = audioFile.name.split('.').pop().toLowerCase()
      const audioKey = `audio/${user.uid}/${audioId}/audio.${ext}`

      // Upload audio to R2
      const audioURL = await uploadToR2(
        audioFile,
        audioKey,
        user.uid,
        (pct) => setUploadProgress(Math.round(pct * (coverFile ? 0.7 : 0.9)))
      )

      // Upload cover to R2 (optional)
      let coverURL = null
      let coverKey = null
      if (coverFile) {
        setUploadStatus('Uploading cover...')
        const imgExt = coverFile.name.split('.').pop().toLowerCase()
        coverKey = `covers/${user.uid}/${audioId}/cover.${imgExt}`
        coverURL = await uploadToR2(
          coverFile,
          coverKey,
          user.uid,
          (pct) => setUploadProgress(70 + Math.round(pct * 0.2))
        )
      }

      setUploadStatus('Processing...')
      setUploadProgress(95)

      // Parse tags
      const parsedTags = tags
        .split(',')
        .map(t => t.trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
        .filter(Boolean)
        .slice(0, 10)

      // Save metadata to Firestore
      await addDoc(collection(db, 'audioPosts'), {
        title: title.trim(),
        description: description.trim(),
        category,
        tags: parsedTags,
        audioURL,
        coverURL,
        duration: audioMeta.duration,
        fileSize: audioMeta.size,
        uid: user.uid,
        creatorName: profile?.displayName || user.displayName || 'Anonymous',
        creatorPhotoURL: profile?.photoURL || user.photoURL || null,
        likeCount: 0,
        commentCount: 0,
        playCount: 0,
        createdAt: serverTimestamp(),
        hidden: false,
        // R2 keys for deletion
        r2AudioKey: audioKey,
        r2CoverKey: coverKey || null,
        // Storage provider flag
        storageProvider: 'r2'
      })

      // Update user audio count
      await updateDoc(doc(db, 'users', user.uid), { audioCount: increment(1) }).catch(() => {})

      setUploadProgress(100)
      setUploadStatus('Published')
      setStage('done')
      toast.success('Your sound is live! 🎧')
      setTimeout(onClose, 2000)
    } catch (err) {
      console.error('Upload error:', err)
      toast.error(err.message || 'Upload failed. Please try again.')
      setStage('info')
    }
  }

  function handleDrop(e) {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file) handleAudioSelect(file)
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && stage !== 'uploading' && onClose()}>
      <div className="modal" style={{ borderRadius: '24px 24px 0 0' }}>
        {/* Header */}
        <div className="modal-header">
          <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '0.95rem', letterSpacing: '0.1em', color: 'var(--neon-blue)' }}>
            {stage === 'done' ? '🎧 Published!' : stage === 'uploading' ? uploadStatus : stage === 'info' ? 'Audio Details' : '+ Upload Audio'}
          </h3>
          {stage !== 'uploading' && stage !== 'done' && (
            <button className="btn btn-icon btn-ghost" onClick={onClose}><X size={18} /></button>
          )}
        </div>

        <div className="modal-body">

          {/* STAGE: Pick file */}
          {stage === 'pick' && (
            <div>
              <div
                className={`upload-dropzone ${dragOver ? 'drag-over' : ''}`}
                onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => audioInputRef.current?.click()}
              >
                <Music size={40} style={{ color: 'var(--neon-blue)', marginBottom: '0.75rem', opacity: 0.8 }} />
                <p style={{ fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: '1rem', marginBottom: '0.5rem' }}>Tap to select audio</p>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>MP3, WAV, M4A, AAC, OGG, WebM</p>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Maximum 8 minutes · 50 MB</p>
              </div>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
                style={{ display: 'none' }}
                onChange={e => e.target.files[0] && handleAudioSelect(e.target.files[0])}
              />
              <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textAlign: 'center', marginTop: '1rem', lineHeight: 1.5 }}>
                ⚠️ You are responsible for content you upload. Inappropriate or unauthorized material may be removed.
              </p>
            </div>
          )}

          {/* STAGE: Info */}
          {stage === 'info' && (
            <div>
              {/* Selected file pill */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem', background: 'var(--bg-surface)', borderRadius: 8, marginBottom: '1rem' }}>
                <Music size={20} style={{ color: 'var(--neon-blue)', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{audioFile.name}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {(audioMeta.size / 1024 / 1024).toFixed(1)} MB · {Math.floor(audioMeta.duration/60)}:{String(Math.floor(audioMeta.duration%60)).padStart(2,'0')}
                  </div>
                </div>
                <button className="btn btn-icon btn-ghost" style={{ width: 28, height: 28 }} onClick={() => { setAudioFile(null); setAudioMeta(null); setStage('pick') }}>
                  <X size={14} />
                </button>
              </div>

              {/* Cover image */}
              <div style={{ marginBottom: '1rem' }}>
                <label className="form-label" style={{ display: 'block', marginBottom: '0.35rem' }}>Cover Image (optional)</label>
                <div
                  onClick={() => coverInputRef.current?.click()}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem', border: '1px dashed var(--border)', borderRadius: 8, cursor: 'pointer', background: 'var(--bg-surface)' }}
                >
                  {coverPreview
                    ? <img src={coverPreview} alt="Cover" style={{ width: 48, height: 48, borderRadius: 6, objectFit: 'cover' }} />
                    : <ImageIcon size={24} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  }
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {coverFile ? coverFile.name : 'Tap to add cover art'}
                  </span>
                </div>
                <input ref={coverInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => e.target.files[0] && handleCoverSelect(e.target.files[0])} />
              </div>

              <div className="form-group">
                <label className="form-label">Title *</label>
                <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Give your sound a name" maxLength={80} required />
              </div>

              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Tell people about this sound…" rows={2} maxLength={500} />
              </div>

              <div className="form-group">
                <label className="form-label">Category</label>
                <select value={category} onChange={e => setCategory(e.target.value)}>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Tags (comma separated)</label>
                <input type="text" value={tags} onChange={e => setTags(e.target.value)} placeholder="bass, chill, remix" maxLength={200} />
              </div>

              <button className="btn btn-primary w-full" style={{ marginTop: '0.5rem' }} onClick={handlePublish}>
                <Upload size={16} /> Publish Sound
              </button>
            </div>
          )}

          {/* STAGE: Uploading */}
          {stage === 'uploading' && (
            <div style={{ textAlign: 'center', padding: '1.5rem 0' }}>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ fontFamily: 'var(--font-brand)', fontSize: '1.1rem', color: 'var(--neon-blue)', marginBottom: '0.5rem' }}>{uploadStatus}</div>
                <div style={{ fontSize: '2rem', fontFamily: 'var(--font-brand)', fontWeight: 900, color: 'var(--neon-blue-bright)', textShadow: '0 0 20px rgba(0,200,255,0.5)' }}>
                  {uploadProgress}%
                </div>
              </div>
              <div className="upload-progress" style={{ marginBottom: '1rem' }}>
                <div className="upload-progress__fill" style={{ width: `${uploadProgress}%` }} />
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Please don't close this window…</p>
            </div>
          )}

          {/* STAGE: Done */}
          {stage === 'done' && (
            <div style={{ textAlign: 'center', padding: '1.5rem 0' }}>
              <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>🎧</div>
              <div style={{ fontFamily: 'var(--font-brand)', fontSize: '1.2rem', color: 'var(--success)', marginBottom: '0.5rem' }}>Published!</div>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Your sound is live for the community.</p>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
