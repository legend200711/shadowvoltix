import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { doc, updateDoc, increment, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { usePlayer } from '../contexts/PlayerContext'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import CommentsSection from '../components/audio/CommentsSection'
import LikeButton from '../components/audio/LikeButton'
import ReportModal from '../components/ui/ReportModal'
import ConfirmModal from '../components/ui/ConfirmModal'
import { deleteAudioPost } from '../utils/deleteAudioPost'
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX,
  RotateCcw, Share2, Flag, ChevronLeft, Trash2, Music
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'

function formatTime(s) {
  if (!s || isNaN(s)) return '0:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]

export default function PlayerPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, isOwner } = useAuth()
  const toast = useToast()
  const {
    track, playing, progress, currentTime, duration,
    volume, speed, audioRef,
    loadTrack, togglePlay, seek, changeVolume, changeSpeed, next, prev
  } = usePlayer()

  const [post, setPost] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [prevVolume, setPrevVolume] = useState(1)
  const [showSpeeds, setShowSpeeds] = useState(false)
  const [playRegistered, setPlayRegistered] = useState(false)

  // Load post
  useEffect(() => {
    const ref = doc(db, 'audioPosts', id)
    const unsub = onSnapshot(ref, snap => {
      if (!snap.exists() || snap.data().hidden) {
        setNotFound(true)
        setLoading(false)
        return
      }
      setPost({ id: snap.id, ...snap.data() })
      setLoading(false)
    })
    return unsub
  }, [id])

  // Load into player when post is ready
  useEffect(() => {
    if (!post) return
    if (track?.id !== post.id) {
      loadTrack({
        id: post.id,
        title: post.title,
        creatorName: post.creatorName,
        photoURL: post.creatorPhotoURL,
        coverURL: post.coverURL || null,
        audioURL: post.audioURL
      })
    }
  }, [post?.id])

  // Register play count once
  useEffect(() => {
    if (playing && post && !playRegistered) {
      setPlayRegistered(true)
      updateDoc(doc(db, 'audioPosts', id), { playCount: increment(1) }).catch(() => {})
    }
  }, [playing, post, playRegistered, id])

  function handleProgressClick(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / rect.width
    seek(Math.max(0, Math.min(1, ratio)))
  }

  function handleReplay() {
    seek(0)
    if (!playing) togglePlay()
  }

  function toggleMute() {
    if (isMuted) {
      changeVolume(prevVolume)
      setIsMuted(false)
    } else {
      setPrevVolume(volume)
      changeVolume(0)
      setIsMuted(true)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    await deleteAudioPost(post, {
      onSuccess: () => {
        toast.success('Audio deleted.')
        loadTrack(null)
        navigate('/')
      },
      onError: msg => {
        toast.error(msg)
        setDeleting(false)
        setShowDeleteConfirm(false)
      }
    })
  }

  function handleShare() {
    const url = window.location.href
    if (navigator.share) {
      navigator.share({ title: post?.title, url }).catch(() => {})
    } else {
      navigator.clipboard.writeText(url).then(() => toast.success('Link copied!'))
    }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <div className="spinner" />
      </div>
    )
  }

  if (notFound) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>🔇</div>
        <h2 style={{ fontFamily: 'var(--font-brand)', marginBottom: '0.5rem' }}>Sound not found</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>This audio may have been removed.</p>
        <button className="btn btn-ghost" onClick={() => navigate('/')}>← Back home</button>
      </div>
    )
  }

  const isThisTrack = track?.id === id

  return (
    <div className="dj-player page-enter">
      {/* Back button */}
      <button
        className="btn btn-ghost"
        style={{ marginBottom: '1rem', padding: '0.4rem 0.75rem', fontSize: '0.82rem' }}
        onClick={() => navigate(-1)}
      >
        <ChevronLeft size={16} /> Back
      </button>

      {/* Artwork */}
      <div className="container">
        <div className={`dj-player__artwork ${playing && isThisTrack ? 'playing' : ''}`} style={{ marginBottom: '1.5rem' }}>
          {post.coverURL
            ? <img src={post.coverURL} alt={post.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg, var(--bg-surface) 0%, var(--bg-secondary) 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '1rem' }}>
                <Music size={60} style={{ color: 'var(--neon-blue)', opacity: 0.7 }} />
                <WaveformViz playing={playing && isThisTrack} />
              </div>
          }
        </div>

        {/* Title & creator */}
        <div style={{ marginBottom: '1.25rem' }}>
          <h1 style={{ fontFamily: 'var(--font-ui)', fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.25rem' }}>
            {post.title}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <img
              src={post.creatorPhotoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(post.creatorName||'U')}&background=1a1a2e&color=00aaff&bold=true`}
              className="avatar avatar-sm"
              alt={post.creatorName}
              style={{ cursor: 'pointer' }}
              onClick={() => navigate(`/profile/${post.uid}`)}
            />
            <div>
              <div
                style={{ fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}
                onClick={() => navigate(`/profile/${post.uid}`)}
              >
                {post.creatorName}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {post.createdAt?.toDate ? formatDistanceToNow(post.createdAt.toDate(), { addSuffix: true }) : ''}
                {post.category && <> · <span className="badge badge-blue" style={{ padding: '0.05rem 0.4rem' }}>{post.category}</span></>}
              </div>
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ marginBottom: '0.5rem' }}>
          <div
            className="dj-player__progress"
            onClick={handleProgressClick}
            style={{ cursor: 'pointer', marginBottom: '0.4rem' }}
          >
            <div
              className="dj-player__progress-fill"
              style={{ width: isThisTrack ? `${progress * 100}%` : '0%' }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            <span>{isThisTrack ? formatTime(currentTime) : '0:00'}</span>
            <span>{formatTime(post.duration)}</span>
          </div>
        </div>

        {/* Main controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
          <button
            className="btn btn-icon btn-ghost"
            onClick={handleReplay}
            aria-label="Replay"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw size={20} />
          </button>

          <button
            className="btn btn-icon btn-ghost"
            onClick={prev}
            aria-label="Previous"
            style={{ width: 44, height: 44, color: 'var(--text-secondary)' }}
          >
            <SkipBack size={22} />
          </button>

          {/* Big play/pause */}
          <button
            onClick={togglePlay}
            aria-label={playing ? 'Pause' : 'Play'}
            style={{
              width: 72, height: 72,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, var(--electric) 0%, var(--neon-blue-bright) 100%)',
              border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: playing ? '0 0 40px rgba(0,200,255,0.6)' : '0 0 20px rgba(0,150,255,0.3)',
              transition: 'all 0.2s',
              flexShrink: 0
            }}
          >
            {playing && isThisTrack
              ? <Pause size={28} color="#fff" />
              : <Play  size={28} color="#fff" style={{ marginLeft: 3 }} />
            }
          </button>

          <button
            className="btn btn-icon btn-ghost"
            onClick={next}
            aria-label="Next"
            style={{ width: 44, height: 44, color: 'var(--text-secondary)' }}
          >
            <SkipForward size={22} />
          </button>

          {/* Speed */}
          <div style={{ position: 'relative' }}>
            <button
              className="btn btn-icon btn-ghost"
              onClick={() => setShowSpeeds(!showSpeeds)}
              aria-label="Playback speed"
              style={{ color: speed !== 1 ? 'var(--neon-blue)' : 'var(--text-secondary)', fontSize: '0.65rem', fontFamily: 'var(--font-ui)', fontWeight: 700, width: 44, height: 44, borderRadius: '50%' }}
            >
              {speed}×
            </button>
            {showSpeeds && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 100 }} onClick={() => setShowSpeeds(false)} />
                <div style={{ position: 'absolute', bottom: '120%', left: '50%', transform: 'translateX(-50%)', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: 10, padding: '0.5rem', zIndex: 101, display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 70 }}>
                  {SPEEDS.map(s => (
                    <button
                      key={s}
                      onClick={() => { changeSpeed(s); setShowSpeeds(false) }}
                      style={{
                        padding: '0.4rem 0.75rem',
                        borderRadius: 6, border: 'none', background: speed === s ? 'var(--accent-glow)' : 'transparent',
                        color: speed === s ? 'var(--neon-blue)' : 'var(--text-secondary)',
                        fontSize: '0.85rem', fontFamily: 'var(--font-ui)', fontWeight: 600, cursor: 'pointer'
                      }}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Volume */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
          <button className="btn" style={{ padding: 0, color: 'var(--text-secondary)' }} onClick={toggleMute}>
            {isMuted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input
            type="range"
            min={0} max={1} step={0.02}
            value={isMuted ? 0 : volume}
            onChange={e => { changeVolume(parseFloat(e.target.value)); setIsMuted(false) }}
            style={{
              flex: 1,
              background: `linear-gradient(90deg, var(--neon-blue) ${(isMuted ? 0 : volume) * 100}%, var(--bg-surface) ${(isMuted ? 0 : volume) * 100}%)`
            }}
            aria-label="Volume"
          />
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem', background: 'var(--bg-card)', borderRadius: 'var(--radius-md)', marginBottom: '1.5rem', border: '1px solid var(--border)' }}>
          <LikeButton audioId={id} likeCount={post.likeCount || 0} size="lg" postOwnerId={post.uid} postTitle={post.title} />
          <button
            className="btn"
            style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', gap: '0.4rem' }}
            onClick={handleShare}
          >
            <Share2 size={17} /> Share
          </button>
          {user && user.uid !== post.uid && (
            <button
              className="btn"
              style={{ color: 'var(--text-muted)', fontSize: '0.78rem', gap: '0.35rem' }}
              onClick={() => setShowReport(true)}
            >
              <Flag size={14} /> Report
            </button>
          )}
          {user && (user.uid === post.uid || isOwner) && (
            <button
              className="btn btn-danger"
              style={{ fontSize: '0.78rem', gap: '0.35rem', padding: '0.35rem 0.65rem' }}
              onClick={() => setShowDeleteConfirm(true)}
            >
              <Trash2 size={14} /> Delete
            </button>
          )}
        </div>

        {/* Description */}
        {post.description && (
          <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--bg-card)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>{post.description}</p>
            {post.tags?.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', marginTop: '0.75rem' }}>
                {post.tags.map(tag => (
                  <span key={tag} style={{ fontSize: '0.7rem', padding: '0.15rem 0.45rem', borderRadius: 10, background: 'rgba(0,100,255,0.1)', color: 'var(--neon-blue)', border: '1px solid rgba(0,100,255,0.2)' }}>
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Comments */}
        <div className="neon-divider" />
        <div style={{ paddingTop: '1rem', paddingBottom: '2rem' }}>
          <CommentsSection audioId={id} ownerId={post.uid} audioTitle={post.title} />
        </div>
      </div>

      {showReport && (
        <ReportModal
          target={{ type: 'audio', id }}
          onClose={() => setShowReport(false)}
        />
      )}

      {showDeleteConfirm && (
        <ConfirmModal
          title="Delete Sound"
          message={`Delete "${post.title}"? This cannot be undone and will remove the audio file permanently.`}
          confirmLabel="Delete"
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
    </div>
  )
}

function WaveformViz({ playing }) {
  const bars = Array.from({ length: 24 }, (_, i) => ({
    h: 4 + Math.sin(i * 0.8) * 12 + Math.random() * 8
  }))
  return (
    <div className={`waveform ${playing ? 'playing' : ''}`}>
      {bars.map((b, i) => (
        <div key={i} className="wave-bar" style={{ height: b.h, animationDelay: `${(i % 4) * 0.1}s` }} />
      ))}
    </div>
  )
}
