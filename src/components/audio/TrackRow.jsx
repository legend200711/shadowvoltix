import { memo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Play, Pause } from 'lucide-react'
import { usePlayer } from '../../contexts/PlayerContext'
import { postToTrack } from '../../utils/tracks'
import { formatDuration } from '../../utils/audioFiles'
import CoverArt from '../ui/CoverArt'
import ArtistLink from '../ui/ArtistLink'
import TrackMenu from './TrackMenu'

// Compact song row — much lighter than AudioCard, used for albums, artist
// pages, playlists and search results.
function TrackRow({ post, queue, number, showArt = true, showAlbum = false, onRemove, removeLabel }) {
  const navigate = useNavigate()
  const { track, playing, buffering, playTrack, togglePlay } = usePlayer()
  const isCurrent = track?.id === post.id

  function handlePlay(e) {
    e.stopPropagation()
    if (isCurrent) { togglePlay(); return }
    playTrack(postToTrack(post), (queue || [post]).map(postToTrack))
  }

  return (
    <div className={`track-row ${isCurrent ? 'current' : ''}`} onClick={() => navigate(`/play/${post.id}`)}>
      <button className="track-row__play" onClick={handlePlay} aria-label={isCurrent && playing ? `Pause ${post.title}` : `Play ${post.title}`}>
        {showArt
          ? <CoverArt src={post.coverURL} size={44} rounded={6} />
          : <span className="track-row__num">{number ?? ''}</span>}
        <span className={`track-row__overlay ${isCurrent ? 'show' : ''}`}>
          {isCurrent && buffering ? <span className="spinner spinner-sm" />
            : isCurrent && playing ? <Pause size={16} /> : <Play size={16} />}
        </span>
      </button>
      <div className="track-row__info">
        <div className="track-row__title truncate">{post.title}</div>
        <div className="track-row__meta truncate">
          <ArtistLink post={post} />
          {showAlbum && post.albumName && <span> · {post.albumName}</span>}
        </div>
      </div>
      <span className="track-row__dur">{formatDuration(post.duration)}</span>
      <TrackMenu post={post} onRemove={onRemove} removeLabel={removeLabel} />
    </div>
  )
}

export default memo(TrackRow)
