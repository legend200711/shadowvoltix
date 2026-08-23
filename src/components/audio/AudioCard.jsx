import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Play, Pause, Heart, MessageCircle, Share2, Flag, Music } from 'lucide-react'
import { usePlayer } from '../../contexts/PlayerContext'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import LikeButton from './LikeButton'
import ReportModal from '../ui/ReportModal'
import { formatDistanceToNow } from 'date-fns'

function formatDuration(s) {
  if (!s || isNaN(s)) return '--:--'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

export default function AudioCard({ post, queue = [] }) {
  const navigate = useNavigate()
  const { loadTrack, track, playing, togglePlay } = usePlayer()
  const { user } = useAuth()
  const toast = useToast()
  const [showReport, setShowReport] = useState(false)

  const isCurrentTrack = track?.id === post.id
  const isPlaying = isCurrentTrack && playing

  function handlePlay(e) {
    e.stopPropagation()
    if (isCurrentTrack) {
      togglePlay()
    } else {
      loadTrack({
        id: post.id,
        title: post.title,
        creatorName: post.creatorName,
        photoURL: post.creatorPhotoURL,
        coverURL: post.coverURL || null,
        audioURL: post.audioURL
      }, queue.map(q => ({
        id: q.id,
        title: q.title,
        creatorName: q.creatorName,
        photoURL: q.creatorPhotoURL,
        coverURL: q.coverURL || null,
        audioURL: q.audioURL
      })))
      setTimeout(() => {
        if (window.__playerRef?.current) {
          window.__playerRef.current.play().catch(() => {})
        }
      }, 200)
    }
  }

  function handleShare(e) {
    e.stopPropagation()
    const url = `${window.location.origin}/play/${post.id}`
    if (navigator.share) {
      navigator.share({ title: post.title, url }).catch(() => {})
    } else {
      navigator.clipboard.writeText(url).then(() => toast.success('Link copied!')).catch(() => {})
    }
  }

  return (
    <div className="audio-card" style={{ marginBottom: '0.75rem' }}>
      {/* Cover art / placeholder */}
      <div
        style={{ position: 'relative', cursor: 'pointer' }}
        onClick={() => navigate(`/play/${post.id}`)}
      >
        {post.coverURL
          ? <img src={post.coverURL} alt={post.title} className="audio-card__cover" />
          : <div className="audio-card__cover-placeholder">
              <div style={{ zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                <Music size={32} style={{ color: 'var(--neon-blue)', opacity: 0.6 }} />
                <span className="badge badge-blue" style={{ fontSize: '0.65rem' }}>{post.category || 'Audio'}</span>
              </div>
            </div>
        }
        {/* Play overlay */}
        <button
          onClick={handlePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          style={{
            position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: isPlaying ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.2)',
            transition: 'background 0.2s',
            cursor: 'pointer', border: 'none'
          }}
        >
          <div style={{
            width: 52, height: 52, borderRadius: '50%',
            background: isPlaying ? 'rgba(0,150,255,0.9)' : 'rgba(0,50,150,0.8)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 0 20px rgba(0,150,255,0.4)',
            border: '2px solid rgba(0,200,255,0.5)',
            transition: 'all 0.2s'
          }}>
            {isPlaying ? <Pause size={22} color="#fff" /> : <Play size={22} color="#fff" style={{ marginLeft: 2 }} />}
          </div>
        </button>

        {/* Category badge */}
        {post.category && (
          <span className="badge badge-blue" style={{ position: 'absolute', top: 8, left: 8 }}>
            {post.category}
          </span>
        )}

        {/* Duration */}
        {post.duration && (
          <span style={{
            position: 'absolute', bottom: 8, right: 8,
            background: 'rgba(0,0,0,0.7)', borderRadius: 4,
            fontSize: '0.72rem', padding: '0.15rem 0.4rem', color: '#fff'
          }}>
            {formatDuration(post.duration)}
          </span>
        )}

        {/* EQ bars when playing */}
        {isPlaying && (
          <div style={{ position: 'absolute', bottom: 8, left: 8 }}>
            <EqBars playing />
          </div>
        )}
      </div>

      {/* Content */}
      <div style={{ padding: '0.875rem' }}>
        {/* Creator row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.6rem' }}>
          <img
            src={post.creatorPhotoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(post.creatorName || 'U')}&background=1a1a2e&color=00aaff&bold=true`}
            className="avatar avatar-sm"
            alt={post.creatorName}
            style={{ cursor: 'pointer' }}
            onClick={() => navigate(`/profile/${post.uid}`)}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{ fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              onClick={() => navigate(`/profile/${post.uid}`)}
            >
              {post.creatorName}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              {post.createdAt?.toDate ? formatDistanceToNow(post.createdAt.toDate(), { addSuffix: true }) : ''}
            </div>
          </div>
        </div>

        {/* Title & description */}
        <div
          style={{ cursor: 'pointer' }}
          onClick={() => navigate(`/play/${post.id}`)}
        >
          <h3 style={{ fontSize: '0.95rem', fontFamily: 'var(--font-ui)', fontWeight: 700, marginBottom: '0.25rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {post.title}
          </h3>
          {post.description && (
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {post.description}
            </p>
          )}
        </div>

        {/* Tags */}
        {post.tags?.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', marginTop: '0.5rem' }}>
            {post.tags.slice(0,5).map(tag => (
              <span key={tag} style={{ fontSize: '0.68rem', padding: '0.1rem 0.4rem', borderRadius: 10, background: 'rgba(0,100,255,0.1)', color: 'var(--neon-blue)', border: '1px solid rgba(0,100,255,0.2)' }}>
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* Actions row */}
        <div style={{ display: 'flex', alignItems: 'center', marginTop: '0.75rem', borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
          <LikeButton audioId={post.id} likeCount={post.likeCount || 0} />

          <button
            className="btn"
            style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', padding: '0.3rem 0.5rem', gap: '0.3rem' }}
            onClick={() => navigate(`/play/${post.id}`)}
          >
            <MessageCircle size={15} />
            {post.commentCount > 0 && <span>{post.commentCount}</span>}
          </button>

          <button
            className="btn"
            style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', padding: '0.3rem 0.5rem', gap: '0.3rem' }}
            onClick={handleShare}
          >
            <Share2 size={15} />
          </button>

          <div style={{ marginLeft: 'auto' }}>
            {user && user.uid !== post.uid && (
              <button
                className="btn"
                style={{ color: 'var(--text-muted)', fontSize: '0.72rem', padding: '0.25rem 0.4rem', gap: '0.25rem' }}
                onClick={e => { e.stopPropagation(); setShowReport(true) }}
              >
                <Flag size={12} /> Report
              </button>
            )}
          </div>
        </div>
      </div>

      {showReport && (
        <ReportModal
          target={{ type: 'audio', id: post.id }}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  )
}

function EqBars({ playing }) {
  return (
    <div className={`eq-bars ${playing ? '' : 'paused'}`} style={{ height: 18 }}>
      {[6,10,8,14,8].map((h, i) => (
        <div key={i} className="eq-bar" style={{ height: h, width: 2 }} />
      ))}
    </div>
  )
}
