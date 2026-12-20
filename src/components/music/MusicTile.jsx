import { memo } from 'react'
import { Link } from 'react-router-dom'
import { Play, Pause } from 'lucide-react'
import { usePlayer } from '../../contexts/PlayerContext'
import { postToTrack } from '../../utils/tracks'
import CoverArt from '../ui/CoverArt'
import ArtistLink from '../ui/ArtistLink'
import FavoriteButton from './FavoriteButton'

// Song tile for shelves and grids: big artwork, title, artist, play button.
// The play button is always visible on touch screens (no hover needed);
// on mouse devices it lifts in on hover/focus. Works with posts or saved tracks.
function MusicTile({ item, queue, size = 'md', priority = false }) {
  const { track, playing, buffering, playTrack, togglePlay } = usePlayer()
  const isCurrent = track?.id === item.id
  const isPlaying = isCurrent && playing

  function handlePlay(e) {
    e.preventDefault()
    e.stopPropagation()
    if (isCurrent) { togglePlay(); return }
    playTrack(postToTrack(item), (queue && queue.length ? queue : [item]).map(postToTrack))
  }

  return (
    <article className={`music-tile music-tile--${size} ${isCurrent ? 'current' : ''}`}>
      <div className="music-tile__media">
      <Link to={`/play/${item.id}`} className="music-tile__art" aria-label={`Open ${item.title}`}>
        <div className="square"><CoverArt src={item.coverURL} alt="" rounded={10} priority={priority} /></div>
        {isCurrent && (
          <span className={`eq-bars music-tile__eq ${isPlaying ? '' : 'paused'}`} aria-hidden="true">
            <span className="eq-bar" /><span className="eq-bar" /><span className="eq-bar" />
          </span>
        )}
      </Link>
      <button className={`music-tile__play ${isCurrent ? 'show' : ''}`} onClick={handlePlay} aria-label={isPlaying ? `Pause ${item.title}` : `Play ${item.title}`}>
        {isCurrent && buffering ? <span className="spinner spinner-sm spinner-light" /> : isPlaying ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <FavoriteButton id={item.id} title={item.title} size={16} className="music-tile__fav" />
      </div>
      <div className="music-tile__info">
        <Link to={`/play/${item.id}`} className="music-tile__title truncate">{item.title}</Link>
        <ArtistLink post={item} className="music-tile__artist artist-link truncate" />
      </div>
    </article>
  )
}

export default memo(MusicTile)
