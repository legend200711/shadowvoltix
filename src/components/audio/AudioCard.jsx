import { useState, memo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Play, Pause, MessageCircle, Share2, Flag, Music, MoreVertical, Trash2, Disc3 } from 'lucide-react'
import { usePlayer } from '../../contexts/PlayerContext'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import LikeButton from './LikeButton'
import ReportModal from '../ui/ReportModal'
import ConfirmModal from '../ui/ConfirmModal'
import { deleteAudioPost } from '../../utils/deleteAudioPost'
import { formatDistanceToNow } from 'date-fns'
import { postToTrack, shareLink, albumPath } from '../../utils/tracks'
import { formatDuration } from '../../utils/audioFiles'
import { useSettings } from '../../contexts/SettingsContext'
import Avatar from '../ui/Avatar'
import ArtistLink from '../ui/ArtistLink'
import TrackMenu from './TrackMenu'
import FavoriteButton from '../music/FavoriteButton'

function AudioCard({ post, queue = [], onDeleted }) {
  const navigate = useNavigate()
  const { loadTrack, playTrack, track, playing, buffering, togglePlay } = usePlayer()
  const { lowData } = useSettings()
  const { user, isOwner: isAdmin } = useAuth()
  const toast = useToast()

  const [showReport, setShowReport] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const isCurrentTrack = track?.id === post.id
  const isPlaying = isCurrentTrack && playing
  const canDelete = user && (user.uid === post.uid || isAdmin)

  function handlePlay(e) {
    e.stopPropagation()
    if (isCurrentTrack) {
      togglePlay()
    } else {
      // Start playback inside the tap (required by iOS / older Android)
      playTrack(postToTrack(post), (queue.length ? queue : [post]).map(postToTrack))
    }
  }

  function handleShare(e) {
    e.stopPropagation()
    // Uses the deploy base path (/shadowvoltix/) — the old link dropped it.
    shareLink({ title: post.title, path: `/play/${post.id}` }, toast)
  }

  async function handleDeleteConfirmed() {
    setDeleting(true)
    await deleteAudioPost(post, {
      onSuccess: () => {
        toast.success('Audio deleted successfully.')
        setShowDeleteConfirm(false)
        // If this track is playing, stop it
        if (isCurrentTrack) loadTrack(null)
        onDeleted?.(post.id)
      },
      onError: (msg) => {
        toast.error(msg)
        setShowDeleteConfirm(false)
      }
    })
    setDeleting(false)
  }

  return (
    <div className={`audio-card ${isCurrentTrack ? 'current' : ''}`}>
      {/* Cover art / placeholder */}
      <div
        className="audio-card__media"
        onClick={() => navigate(`/play/${post.id}`)}
      >
        {post.coverURL && !lowData
          ? <img src={post.coverURL} alt={post.title} className="audio-card__cover" loading="lazy" decoding="async" />
          : <div className="audio-card__cover-placeholder">
              <Music size={30} className="audio-card__ph-icon" />
            </div>
        }
        {/* Play overlay */}
        <button
          onClick={handlePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className={`audio-card__play ${isPlaying ? 'playing' : ''}`}
        >
          {/* above the placeholder art (its icon used to swallow taps) */}
          <span className="audio-card__play-disc">
            {isCurrentTrack && buffering ? <span className="spinner spinner-light" style={{ width: 20, height: 20, borderWidth: 2 }} />
              : isPlaying ? <Pause size={20} color="#fff" /> : <Play size={20} color="#fff" style={{ marginLeft: 2 }} />}
          </span>
        </button>

        {post.category && (
          <span className="badge badge-blue audio-card__badge">
            {post.category}
          </span>
        )}
        {post.duration && (
          <span className="audio-card__dur">
            {formatDuration(post.duration)}
          </span>
        )}
        {isPlaying && (
          <div className="audio-card__eq">
            <EqBars playing />
          </div>
        )}
      </div>

      {/* Content */}
      <div className="audio-card__body">
        {/* Creator row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.6rem' }}>
          <Avatar
            src={post.creatorPhotoURL}
            name={post.creatorName}
            size={36}
            onClick={() => navigate(`/profile/${post.uid}`)}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="truncate" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
              <ArtistLink post={post} />
            </div>
            <div className="truncate" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              {post.artistName && post.creatorName && post.artistName !== post.creatorName && (
                <>by <Link to={`/profile/${post.uid}`} onClick={e => e.stopPropagation()} style={{ color: 'var(--text-secondary)' }}>{post.creatorName}</Link> · </>
              )}
              {post.createdAt?.toDate ? formatDistanceToNow(post.createdAt.toDate(), { addSuffix: true }) : ''}
            </div>
          </div>

          <TrackMenu post={post} />

          {/* ⋮ menu — only for own posts or admin */}
          {canDelete && (
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <button
                className="btn btn-icon btn-ghost"
                style={{ width: 32, height: 32, color: 'var(--text-muted)' }}
                onClick={e => { e.stopPropagation(); setShowMenu(m => !m) }}
                aria-label="More options"
              >
                <MoreVertical size={16} />
              </button>
              {showMenu && (
                <>
                  <div style={{ position: 'fixed', inset: 0, zIndex: 50 }} onClick={() => setShowMenu(false)} />
                  <div style={{
                    position: 'absolute', right: 0, top: '110%', zIndex: 51,
                    background: 'var(--bg-secondary)', border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)', padding: '0.35rem',
                    minWidth: 140, boxShadow: '0 8px 24px rgba(0,0,0,0.5)'
                  }}>
                    <button
                      className="btn"
                      style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, fontSize: '0.83rem', color: 'var(--danger)', justifyContent: 'flex-start' }}
                      onClick={e => { e.stopPropagation(); setShowMenu(false); setShowDeleteConfirm(true) }}
                    >
                      <Trash2 size={14} /> Delete Audio
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Title & description */}
        <div style={{ cursor: 'pointer' }} onClick={() => navigate(`/play/${post.id}`)}>
          <h3 className="audio-card__title">
            {post.title}
          </h3>
          {post.albumName && post.albumId && (
            <Link to={albumPath(post.albumId)} onClick={e => e.stopPropagation()} className="album-chip">
              <Disc3 size={12} /> {post.albumName}{post.trackNumber ? ` · Track ${post.trackNumber}` : ''}
            </Link>
          )}
          {post.description && (
            <p className="audio-card__desc">
              {post.description}
            </p>
          )}
        </div>

        {/* Tags */}
        {post.tags?.length > 0 && (
          <div className="audio-card__tags">
            {post.tags.slice(0, 5).map(tag => (
              <span key={tag} className="tag-chip">
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* Actions row */}
        <div className="audio-card__actions">
          <LikeButton audioId={post.id} likeCount={post.likeCount || 0} postOwnerId={post.uid} postTitle={post.title} />
          <FavoriteButton id={post.id} title={post.title} size={16} />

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

      {/* Modals */}
      {showReport && (
        <ReportModal
          target={{ type: 'audio', id: post.id, contentId: post.id, reportedUid: post.uid }}
          onClose={() => setShowReport(false)}
        />
      )}
      {showDeleteConfirm && (
        <ConfirmModal
          title="Delete this audio?"
          message="This will permanently remove the audio from ShadowVoltix. This cannot be undone."
          confirmLabel="Delete"
          loading={deleting}
          onConfirm={handleDeleteConfirmed}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
    </div>
  )
}

export default memo(AudioCard)

function EqBars({ playing }) {
  return (
    <div className={`eq-bars ${playing ? '' : 'paused'}`} style={{ height: 18 }}>
      {[6, 10, 8, 14, 8].map((h, i) => (
        <div key={i} className="eq-bar" style={{ height: h, width: 2 }} />
      ))}
    </div>
  )
}
