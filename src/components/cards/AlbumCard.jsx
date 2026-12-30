import { memo } from 'react'
import { Link } from 'react-router-dom'
import { Play, Pause, Disc3 } from 'lucide-react'
import Artwork from '../common/Artwork'
import ArtistLink from '../common/ArtistLink'
import { usePlayerActions, useNowPlaying } from '../../contexts/PlayerContext'
import { releaseYear } from '../../utils/tracks'

/** Album tile: artwork, play button, name, artist and year. */
function AlbumCard({ album, showArtist = true }) {
  const { playTrack, togglePlay } = usePlayerActions()
  const { trackId, playing } = useNowPlaying()
  const tracks = album.tracks || []
  const isCurrent = !!trackId && tracks.some(t => t.id === trackId)
  const year = album.releaseDate ? String(album.releaseDate).slice(0, 4) : (tracks[0] ? releaseYear(tracks[0]) : '')
  const sub = []
  if (!showArtist) sub.push(`${album.trackCount || tracks.length} track${(album.trackCount || tracks.length) === 1 ? '' : 's'}`)
  if (year) sub.push(year)

  const onPlay = () => {
    if (isCurrent) togglePlay()
    else if (tracks.length) playTrack(tracks[0], tracks)
  }

  return (
    <div className={`media-card${isCurrent ? ' is-current' : ''}`}>
      <div className="media-card__media">
        <Link to={`/album/${album.albumId}`} className="media-card__link" aria-label={`Open album ${album.albumName}`}>
          <Artwork src={album.coverURL} alt="" className="media-card__art" icon={Disc3} />
        </Link>
        {tracks.length > 0 && (
          <button
            type="button"
            className="media-card__play"
            onClick={onPlay}
            aria-label={isCurrent && playing ? `Pause ${album.albumName}` : `Play ${album.albumName}`}
          >
            {isCurrent && playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
        )}
      </div>
      <div className="media-card__body">
        <Link to={`/album/${album.albumId}`} className="media-card__title truncate">{album.albumName}</Link>
        <p className="media-card__sub truncate">
          {showArtist && <ArtistLink uid={album.uid} name={album.artistName} />}
          {showArtist && sub.length > 0 && <span className="dot-sep" aria-hidden="true">·</span>}
          {sub.join(' · ')}
        </p>
      </div>
    </div>
  )
}

export default memo(AlbumCard)
