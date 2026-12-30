import { memo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Play, Pause, MessageCircle, Share2, Loader2, Disc3 } from 'lucide-react'
import { useNowPlaying, usePlayerActions } from '../../contexts/PlayerContext'
import { useUI } from '../../contexts/UIContext'
import { useToast } from '../../contexts/ToastContext'
import { useSettings } from '../../contexts/SettingsContext'
import LikeButton from './LikeButton'
import TrackMenu from './TrackMenu'
import EqBars from './EqBars'
import Artwork from '../common/Artwork'
import Avatar from '../common/Avatar'
import ArtistLink from '../common/ArtistLink'
import { getArtistName, tsToDate, formatReleaseDate } from '../../utils/tracks'
import { formatDuration } from '../../utils/media'
import { shareUrls, shareWithToast } from '../../utils/share'
import { formatDistanceToNow } from 'date-fns'

/**
 * Feed card for a song. Tapping play starts playback immediately (the queue
 * is the list the card belongs to). In Low-Data Mode the card is compact and
 * shows no artwork.
 */
function AudioCard({ post, queue = [], onDeleted, onUpdated }) {
  const navigate = useNavigate()
  const { trackId, playing, buffering } = useNowPlaying()
  const { playTrack, togglePlay } = usePlayerActions()
  const { openAuth } = useUI()
  const { lowData } = useSettings()
  const toast = useToast()

  const isCurrentTrack = trackId === post.id
  const isPlaying = isCurrentTrack && playing
  const isLoading = isCurrentTrack && buffering && !playing
  const artist = getArtistName(post)
  const created = tsToDate(post.createdAt)
  const release = formatReleaseDate(post.releaseDate)

  function handlePlay(e) {
    e.stopPropagation()
    if (isCurrentTrack) togglePlay()
    else playTrack(post, queue.length ? queue : [post])
  }

  function handleShare(e) {
    e.stopPropagation()
    shareWithToast(toast, { title: post.title, text: artist ? `${post.title} — ${artist}` : post.title, url: shareUrls.track(post.id) })
  }

  const open = () => navigate(`/play/${post.id}`)

  return (
    <article className={`audio-card ${lowData ? 'audio-card--compact' : ''} ${isCurrentTrack ? 'is-current' : ''}`}>
      {!lowData && (
        <div className="audio-card__media" onClick={open}>
          <Artwork src={post.coverURL} alt={post.title} className="audio-card__art" rounded="none" />
          <button className={`audio-card__play ${isPlaying ? 'is-playing' : ''}`} onClick={handlePlay} aria-label={isPlaying ? `Pause ${post.title}` : `Play ${post.title}`}>
            <span className="audio-card__play-btn">
              {isLoading ? <Loader2 size={22} className="spin" /> : isPlaying ? <Pause size={22} /> : <Play size={22} style={{ marginLeft: 2 }} />}
            </span>
          </button>
          {post.category && <span className="badge badge-blue audio-card__badge">{post.category}</span>}
          {post.duration > 0 && <span className="audio-card__duration">{formatDuration(post.duration)}</span>}
          {isPlaying && <div className="audio-card__eq"><EqBars playing size={18} /></div>}
        </div>
      )}

      <div className="audio-card__body">
        <div className="audio-card__head">
          {lowData && (
            <button className={`audio-card__play-inline ${isPlaying ? 'is-playing' : ''}`} onClick={handlePlay} aria-label={isPlaying ? `Pause ${post.title}` : `Play ${post.title}`}>
              {isLoading ? <Loader2 size={18} className="spin" /> : isPlaying ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}
            </button>
          )}
          <div className="audio-card__titles">
            <h3 className="audio-card__title truncate">
              <Link to={`/play/${post.id}`}>{post.title}</Link>
            </h3>
            <div className="audio-card__artist truncate">
              {artist ? <ArtistLink uid={post.uid} name={artist} /> : null}
              {post.albumId && post.albumName && (
                <>
                  <span className="dot-sep" aria-hidden="true">·</span>
                  <Link to={`/album/${post.albumId}`} className="album-link"><Disc3 size={11} /> {post.albumName}</Link>
                </>
              )}
            </div>
          </div>
          <TrackMenu track={post} onDeleted={() => onDeleted && onDeleted(post.id)} onUpdated={onUpdated} />
        </div>

        {!lowData && post.description && (
          <p className="audio-card__desc" onClick={open}>{post.description}</p>
        )}

        {!lowData && post.tags?.length > 0 && (
          <div className="audio-card__tags">
            {post.tags.slice(0, 5).map(tag => <span key={tag} className="tag">#{tag}</span>)}
          </div>
        )}

        <div className="audio-card__footer">
          <Link to={`/artist/${post.uid}`} className="audio-card__creator" aria-label={`Uploaded by ${post.creatorName || artist}`}>
            <Avatar src={post.creatorPhotoURL} name={post.creatorName || artist} size={22} />
            <span className="truncate">
              {release ? `Released ${release}` : created ? formatDistanceToNow(created, { addSuffix: true }) : ''}
            </span>
          </Link>
          <div className="audio-card__actions">
            <LikeButton audioId={post.id} likeCount={post.likeCount || 0} postOwnerId={post.uid} postTitle={post.title} onRequireAuth={() => openAuth('Sign in to like songs.')} />
            <Link to={`/play/${post.id}#comments`} className="btn audio-card__action" aria-label="Comments">
              <MessageCircle size={15} />
              {post.commentCount > 0 && <span>{post.commentCount}</span>}
            </Link>
            <button className="btn audio-card__action" onClick={handleShare} aria-label="Share">
              <Share2 size={15} />
            </button>
          </div>
        </div>
      </div>
    </article>
  )
}

export default memo(AudioCard)
