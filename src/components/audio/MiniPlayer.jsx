import { memo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Play, Pause, X, SkipBack, SkipForward, ListMusic, Loader2, RotateCcw } from 'lucide-react'
import { usePlayerActions, usePlayerProgress, usePlayerState } from '../../contexts/PlayerContext'
import { useUI } from '../../contexts/UIContext'
import { getArtistName } from '../../utils/tracks'
import Artwork from '../common/Artwork'
import ArtistLink from '../common/ArtistLink'

// Thin progress line (only this part re-renders as the song plays).
const MiniProgress = memo(function MiniProgress() {
  const { progress, buffered, duration } = usePlayerProgress()
  const bufPct = duration ? Math.min(100, (buffered / duration) * 100) : 0
  return (
    <div className="mini-player__progress" aria-hidden="true">
      <div className="mini-player__buffered" style={{ width: `${bufPct}%` }} />
      <div className="mini-player__fill" style={{ width: `${progress * 100}%` }} />
    </div>
  )
})

export default function MiniPlayer() {
  const { track, playing, buffering, error, queue } = usePlayerState()
  const { togglePlay, next, prev, loadTrack, retry } = usePlayerActions()
  const { openQueue } = useUI()
  const navigate = useNavigate()
  const location = useLocation()

  if (!track) return null
  // The full player already shows these controls.
  if (location.pathname === `/play/${track.id}`) return null

  const artist = getArtistName(track)
  const showPause = playing || buffering
  const multiple = queue.length > 1
  const open = () => navigate(`/play/${track.id}`)

  return (
    <div className={`mini-player ${error && error.fatal ? 'has-error' : ''}`} role="region" aria-label="Now playing">
      <MiniProgress />
      <button className="mini-player__art" onClick={open} aria-label={`Open player: ${track.title}`}>
        <Artwork src={track.coverURL} alt="" size={46} rounded="sm" />
      </button>

      <div className="mini-player__info">
        <button className="mini-player__title truncate" onClick={open}>{track.title}</button>
        {error ? (
          <div className={`mini-player__status ${error.fatal ? 'is-error' : ''}`} role="status">
            <span className="truncate">{error.message}</span>
          </div>
        ) : (
          <div className="mini-player__artist truncate">
            {artist ? <ArtistLink uid={track.uid} name={artist} /> : null}
          </div>
        )}
      </div>

      <div className="mini-player__controls">
        {multiple && (
          <button className="btn btn-icon btn-ghost mini-player__skip" onClick={prev} aria-label="Previous track">
            <SkipBack size={18} />
          </button>
        )}
        {error && error.fatal ? (
          <button className="btn btn-icon mini-player__play" onClick={retry} aria-label="Retry">
            <RotateCcw size={18} />
          </button>
        ) : (
          <button className="btn btn-icon mini-player__play" onClick={togglePlay} aria-label={showPause ? 'Pause' : 'Play'}>
            {buffering && !playing
              ? <Loader2 size={18} className="spin" />
              : showPause ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: 2 }} />}
          </button>
        )}
        {multiple && (
          <button className="btn btn-icon btn-ghost mini-player__skip" onClick={next} aria-label="Next track">
            <SkipForward size={18} />
          </button>
        )}
        <button className="btn btn-icon btn-ghost mini-player__queue" onClick={openQueue} aria-label="Queue">
          <ListMusic size={17} />
        </button>
        <button className="btn btn-icon btn-ghost mini-player__close" onClick={() => loadTrack(null)} aria-label="Close player">
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
