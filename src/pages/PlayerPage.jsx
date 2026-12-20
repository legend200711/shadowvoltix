import { useState, useEffect, useMemo, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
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
  RotateCcw, Share2, Flag, ChevronLeft, Trash2, Music,
  Shuffle, Repeat, Repeat1, ListMusic, ListPlus, Disc3, AlertTriangle
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { postToTrack, shareLink, albumPath } from '../utils/tracks'
import { useSettings } from '../contexts/SettingsContext'
import Avatar from '../components/ui/Avatar'
import ArtistLink from '../components/ui/ArtistLink'
import CoverArt from '../components/ui/CoverArt'
import FavoriteButton from '../components/music/FavoriteButton'
import QueueSheet from '../components/audio/QueueSheet'
import AddToPlaylistModal from '../components/audio/AddToPlaylistModal'

function formatTime(s) {
  if (!s || isNaN(s) || !isFinite(s)) return '0:00'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${sec.toString().padStart(2, '0')}`
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]

export default function PlayerPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, isOwner } = useAuth()
  const toast = useToast()
  const {
    track, playing, buffering, error, progress, currentTime, duration,
    volume, speed, shuffle, repeat, queue,
    loadTrack, togglePlay, seek, changeVolume, changeSpeed, next, prev,
    toggleShuffle, cycleRepeat
  } = usePlayer()
  const { lowData } = useSettings()
  const [showQueue, setShowQueue] = useState(false)
  const [showPlaylist, setShowPlaylist] = useState(false)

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
    setLoading(true)
    setNotFound(false)
    const unsub = onSnapshot(ref, snap => {
      if (!snap.exists() || snap.data().hidden) {
        setNotFound(true)
        setLoading(false)
        return
      }
      setPost({ id: snap.id, ...snap.data() })
      setLoading(false)
    }, () => {
      // Hidden/removed posts are denied by rules for visitors — show "not found"
      setNotFound(true)
      setLoading(false)
    })
    return unsub
  }, [id])

  // Load into player when post is ready
  useEffect(() => {
    if (!post) return
    if (track?.id !== post.id) {
      // Load (don't auto-play) — keeps the existing queue if the song is in it
      loadTrack(postToTrack(post))
    }
  }, [post?.id])

  // Follow the player: when next/prev/auto-advance moves off the song shown
  // here, show the new song's page.
  const prevTrackIdRef = useRef(null)
  useEffect(() => {
    if (prevTrackIdRef.current === id && track && track.id !== id) {
      navigate(`/play/${track.id}`, { replace: true })
    }
    prevTrackIdRef.current = track?.id ?? null
  }, [track?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Reset per-song state when the route changes
  useEffect(() => { setPlayRegistered(false) }, [id])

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
    shareLink({ title: post?.title, path: `/play/${id}` }, toast)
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
      <div className="container player-layout">
        <div className="player-layout__art">
        <div className={`dj-player__artwork ${playing && isThisTrack ? 'playing' : ''}`}>
          {post.coverURL
            ? <CoverArt src={post.coverURL} alt={post.title} priority rounded={0} />
            : <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg, var(--bg-surface) 0%, var(--bg-secondary) 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '1rem' }}>
                <Music size={60} style={{ color: 'var(--neon-blue)', opacity: 0.7 }} />
                {!lowData && <WaveformViz playing={playing && isThisTrack} />}
              </div>
          }
        </div>
        {/* Electric visualizer — CSS only (no Web Audio: that would mute
            cross-origin audio files that lack CORS headers) */}
        <div className={`electric-viz ${playing && isThisTrack ? 'playing' : ''}`} aria-hidden="true">
          {Array.from({ length: 28 }, (_, i) => <span key={i} style={{ '--i': i }} />)}
        </div>
        </div>

        <div className="player-layout__main">
        {/* Title & creator */}
        <div style={{ marginBottom: '1.25rem' }}>
          <div className="player-title-row">
            <h1 className="player-title">{post.title}</h1>
            <FavoriteButton id={post.id} title={post.title} size={20} className="fav-btn--boxed" />
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.5rem' }}>
            <ArtistLink post={post} style={{ color: 'var(--neon-blue)' }} />
          </div>
          {post.albumId && post.albumName && (
            <Link to={albumPath(post.albumId)} className="album-chip" style={{ marginBottom: '0.6rem' }}>
              <Disc3 size={13} /> {post.albumName}{post.trackNumber ? ` · Track ${post.trackNumber}` : ''}
            </Link>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Avatar
              src={post.creatorPhotoURL}
              name={post.creatorName}
              size={32}
              onClick={() => navigate(`/profile/${post.uid}`)}
            />
            <div>
              <div
                style={{ fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', color: 'var(--text-secondary)' }}
                onClick={() => navigate(`/profile/${post.uid}`)}
              >
                Uploaded by {post.creatorName}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {post.releaseDate ? `Released ${post.releaseDate}` : post.createdAt?.toDate ? formatDistanceToNow(post.createdAt.toDate(), { addSuffix: true }) : ''}
                {post.category && <> · <span className="badge badge-blue" style={{ padding: '0.05rem 0.4rem' }}>{post.category}</span></>}
                {post.genre && <> · {post.genre}</>}
              </div>
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div style={{ marginBottom: '0.5rem' }}>
          {isThisTrack && (buffering || error) && (
            <div className={`player-status ${error ? 'error' : ''}`} role="status" aria-live="polite">
              {error ? <><AlertTriangle size={14} /> {error}</> : <><span className="spinner spinner-sm" /> Buffering…</>}
            </div>
          )}
          <div
            className={`dj-player__progress ${isThisTrack && buffering ? 'buffering' : ''}`}
            onClick={handleProgressClick}
            style={{ cursor: 'pointer', marginBottom: '0.4rem' }}
            role="slider" aria-label="Seek" aria-valuemin={0} aria-valuemax={Math.round(duration) || 0} aria-valuenow={Math.round(currentTime)}
          >
            <div
              className="dj-player__progress-fill"
              style={{ width: isThisTrack ? `${progress * 100}%` : '0%' }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            <span>{isThisTrack ? formatTime(currentTime) : '0:00'}</span>
            <span>{formatTime(isThisTrack && duration ? duration : post.duration)}</span>
          </div>
        </div>

        {/* Main controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
          <button
            className="btn btn-icon btn-ghost"
            onClick={toggleShuffle}
            aria-label="Shuffle"
            aria-pressed={shuffle}
            style={{ color: shuffle ? 'var(--neon-blue-bright)' : 'var(--text-secondary)' }}
          >
            <Shuffle size={19} />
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
            className={`player-main-btn ${playing && isThisTrack ? 'playing' : ''}`}
          >
            {isThisTrack && buffering
              ? <span className="spinner spinner-light" style={{ width: 28, height: 28 }} />
              : playing && isThisTrack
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

          <button
            className="btn btn-icon btn-ghost"
            onClick={cycleRepeat}
            aria-label={`Repeat: ${repeat}`}
            style={{ color: repeat !== 'off' ? 'var(--neon-blue-bright)' : 'var(--text-secondary)' }}
          >
            {repeat === 'one' ? <Repeat1 size={19} /> : <Repeat size={19} />}
          </button>
        </div>

        {/* Secondary controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <button className="btn btn-ghost sm" onClick={handleReplay} aria-label="Replay"><RotateCcw size={14} /> Replay</button>
          <button className="btn btn-ghost sm" onClick={() => setShowQueue(true)} aria-label="Queue"><ListMusic size={14} /> Queue{queue.length > 1 ? ` (${queue.length})` : ''}</button>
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.25rem', padding: '0.75rem', background: 'var(--bg-card)', borderRadius: 'var(--radius-md)', marginBottom: '1.5rem', border: '1px solid var(--border)' }}>
          <LikeButton audioId={id} likeCount={post.likeCount || 0} size="lg" postOwnerId={post.uid} postTitle={post.title} />
          <button
            className="btn"
            style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', gap: '0.4rem' }}
            onClick={() => setShowPlaylist(true)}
          >
            <ListPlus size={17} /> Save
          </button>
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
        {(post.description || post.albumDescription) && (
          <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--bg-card)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
            {post.description && <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.6, whiteSpace: 'pre-line' }}>{post.description}</p>}
            {post.albumDescription && <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.6, whiteSpace: 'pre-line', marginTop: post.description ? '0.5rem' : 0 }}>{post.albumDescription}</p>}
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
      </div>

      {showQueue && <QueueSheet onClose={() => setShowQueue(false)} />}
      {showPlaylist && <AddToPlaylistModal post={post} onClose={() => setShowPlaylist(false)} />}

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
  // Generated once — the old version re-randomised on every render
  const bars = useMemo(() => Array.from({ length: 24 }, (_, i) => ({
    h: 4 + Math.sin(i * 0.8) * 12 + ((i * 7) % 8)
  })), [])
  return (
    <div className={`waveform ${playing ? 'playing' : ''}`}>
      {bars.map((b, i) => (
        <div key={i} className="wave-bar" style={{ height: b.h, animationDelay: `${(i % 4) * 0.1}s` }} />
      ))}
    </div>
  )
}
