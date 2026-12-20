import { useState } from 'react'
import { usePlayer } from '../../contexts/PlayerContext'
import { useNavigate } from 'react-router-dom'
import { Play, Pause, X, SkipForward, ListMusic, AlertTriangle } from 'lucide-react'
import { formatDuration } from '../../utils/audioFiles'
import CoverArt from '../ui/CoverArt'
import QueueSheet from './QueueSheet'
import FavoriteButton from '../music/FavoriteButton'

export default function MiniPlayer() {
  const { track, playing, buffering, error, progress, currentTime, duration, togglePlay, seek, loadTrack, next, queue } = usePlayer()
  const navigate = useNavigate()
  const [showQueue, setShowQueue] = useState(false)

  if (!track) return null

  function handleProgressClick(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / rect.width
    seek(Math.max(0, Math.min(1, ratio)))
  }

  return (
    <>
      <div className="mini-player" role="region" aria-label="Now playing">
        <div style={{ cursor: 'pointer', flexShrink: 0 }} onClick={() => navigate(`/play/${track.id}`)}>
          <CoverArt src={track.coverURL} size={48} rounded={8} style={{ border: '1px solid var(--border-glow)' }} />
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="truncate" style={{ fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', lineHeight: 1.3 }} onClick={() => navigate(`/play/${track.id}`)}>
            {track.title}
          </div>
          <div className="truncate" style={{ fontSize: '0.72rem', color: error ? 'var(--danger)' : 'var(--text-secondary)', marginBottom: '0.25rem', lineHeight: 1.3 }}>
            {error
              ? <><AlertTriangle size={11} style={{ verticalAlign: '-1px' }} /> {error}</>
              : buffering ? 'Buffering…' : track.artistName}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div className={`progress-bar ${buffering ? 'buffering' : ''}`} style={{ flex: 1 }} onClick={handleProgressClick}
              role="slider" aria-label="Seek" aria-valuemin={0} aria-valuemax={Math.round(duration) || 0} aria-valuenow={Math.round(currentTime)}>
              <div className="progress-bar__fill" style={{ width: `${progress * 100}%` }} />
            </div>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', flexShrink: 0 }}>
              {formatDuration(currentTime) === '--:--' ? '0:00' : formatDuration(currentTime)}
              {duration ? ` / ${formatDuration(duration)}` : ''}
            </span>
          </div>
        </div>

        <FavoriteButton id={track.id} title={track.title} size={16} className="mini-player__extra mini-player__fav" />
        <button className="btn btn-icon mini-player__play" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
          {buffering ? <span className="spinner spinner-sm spinner-light" /> : playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button className="btn btn-icon btn-ghost mini-player__extra" style={{ width: 34, height: 34 }} onClick={next} aria-label="Next track" disabled={queue.length < 2}>
          <SkipForward size={16} />
        </button>
        <button className="btn btn-icon btn-ghost mini-player__extra" style={{ width: 34, height: 34 }} onClick={() => setShowQueue(true)} aria-label="Open queue">
          <ListMusic size={16} />
        </button>
        <button className="btn btn-icon btn-ghost" style={{ flexShrink: 0, width: 30, height: 30 }} onClick={() => loadTrack(null)} aria-label="Close player">
          <X size={14} />
        </button>
      </div>
      {showQueue && <QueueSheet onClose={() => setShowQueue(false)} />}
    </>
  )
}
