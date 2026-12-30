import { memo } from 'react'
import { Link } from 'react-router-dom'
import { Play, Pause, Loader2, EyeOff } from 'lucide-react'
import { useNowPlaying, usePlayerActions } from '../../contexts/PlayerContext'
import { getArtistName } from '../../utils/tracks'
import { formatDuration } from '../../utils/media'
import Artwork from '../common/Artwork'
import ArtistLink from '../common/ArtistLink'
import TrackMenu from './TrackMenu'
import EqBars from './EqBars'

/**
 * Compact song row used by albums, playlists, search, library and artist pages.
 * Tapping the row plays the song with `list` as the queue; the artist and
 * album names are real links.
 */
function TrackRow({ track, list, index, showArt = true, showAlbum = false, extraMeta = '', onDeleted, onUpdated, extraActions }) {
  const { trackId, playing, buffering } = useNowPlaying()
  const { playTrack, togglePlay } = usePlayerActions()
  const isCurrent = trackId === track.id
  const artist = getArtistName(track)

  const handlePlay = () => {
    if (isCurrent) togglePlay()
    else playTrack(track, list && list.length ? list : [track])
  }
  const label = `${isCurrent && playing ? 'Pause' : 'Play'} ${track.title}`

  return (
    <div className={`track-row ${isCurrent ? 'is-current' : ''} ${track.hidden ? 'is-hidden' : ''}`}>
      <button className="track-row__lead" onClick={handlePlay} aria-label={label}>
        {showArt ? (
          <Artwork src={track.coverURL} size={44} rounded="sm">
            <span className={`track-row__overlay ${isCurrent ? 'is-visible' : ''}`} aria-hidden="true">
              {isCurrent && buffering && !playing ? <Loader2 size={16} className="spin" />
                : isCurrent && playing ? <Pause size={16} /> : <Play size={16} />}
            </span>
          </Artwork>
        ) : (
          <span className="track-row__num" aria-hidden="true">
            {isCurrent && playing ? <EqBars playing size={14} />
              : isCurrent && buffering ? <Loader2 size={14} className="spin" />
                : (index != null ? index : <Play size={14} />)}
          </span>
        )}
      </button>
      <div className="track-row__info" onClick={handlePlay}>
        <button className="track-row__title truncate" onClick={e => { e.stopPropagation(); handlePlay() }} tabIndex={-1} aria-hidden="true">
          {track.title}
        </button>
        <span className="track-row__meta truncate">
          {track.hidden && <span className="badge badge-warning"><EyeOff size={10} /> Hidden</span>}
          {artist ? <ArtistLink uid={track.uid} name={artist} /> : null}
          {showAlbum && track.albumId && track.albumName && (
            <>
              <span className="dot-sep" aria-hidden="true">·</span>
              <Link to={`/album/${track.albumId}`} onClick={e => e.stopPropagation()} className="album-link">{track.albumName}</Link>
            </>
          )}
          {extraMeta && (
            <>
              <span className="dot-sep" aria-hidden="true">·</span>
              <span>{extraMeta}</span>
            </>
          )}
        </span>
      </div>
      <span className="track-row__time">{formatDuration(track.duration)}</span>
      <TrackMenu track={track} onDeleted={onDeleted} onUpdated={onUpdated} extraActions={extraActions} />
    </div>
  )
}

export default memo(TrackRow)
