import { usePlayer } from '../../contexts/PlayerContext'
import { useNavigate } from 'react-router-dom'
import { Play, Pause, X } from 'lucide-react'

function formatTime(s) {
  if (!s || isNaN(s)) return '0:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

export default function MiniPlayer() {
  const { track, playing, progress, currentTime, duration, togglePlay, seek, loadTrack } = usePlayer()
  const navigate = useNavigate()

  if (!track) return null

  function handleProgressClick(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / rect.width
    seek(Math.max(0, Math.min(1, ratio)))
  }

  return (
    <div className="mini-player">
      {/* Cover */}
      <div
        style={{ width: 48, height: 48, borderRadius: 8, overflow: 'hidden', flexShrink: 0, cursor: 'pointer', border: '1px solid var(--border-glow)' }}
        onClick={() => navigate(`/play/${track.id}`)}
      >
        {track.coverURL
          ? <img src={track.coverURL} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <div style={{ width: '100%', height: '100%', background: 'var(--bg-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <EqBars playing={playing} />
            </div>
        }
      </div>

      {/* Info + Progress */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{ fontSize: '0.85rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer', marginBottom: '0.25rem' }}
          onClick={() => navigate(`/play/${track.id}`)}
        >
          {track.title}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div
            className="progress-bar"
            style={{ flex: 1 }}
            onClick={handleProgressClick}
          >
            <div className="progress-bar__fill" style={{ width: `${progress * 100}%` }} />
          </div>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', flexShrink: 0 }}>
            {formatTime(currentTime)}
          </span>
        </div>
      </div>

      {/* Controls */}
      <button
        className="btn btn-icon"
        style={{ background: 'linear-gradient(135deg, var(--electric), var(--neon-blue))', color: '#fff', flexShrink: 0 }}
        onClick={togglePlay}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause size={18} /> : <Play size={18} />}
      </button>

      <button
        className="btn btn-icon btn-ghost"
        style={{ flexShrink: 0, width: 32, height: 32 }}
        onClick={() => loadTrack(null)}
        aria-label="Close player"
      >
        <X size={14} />
      </button>
    </div>
  )
}

function EqBars({ playing }) {
  return (
    <div className={`eq-bars ${playing ? '' : 'paused'}`} style={{ height: 24 }}>
      {[8, 16, 12, 20, 10].map((h, i) => (
        <div key={i} className="eq-bar" style={{ height: h }} />
      ))}
    </div>
  )
}
