import { X, Shuffle, Repeat, Repeat1, Trash2 } from 'lucide-react'
import { usePlayer } from '../../contexts/PlayerContext'
import CoverArt from '../ui/CoverArt'

export default function QueueSheet({ onClose }) {
  const { track, upNext, jumpTo, removeFromQueue, clearUpcoming, shuffle, repeat, toggleShuffle, cycleRepeat } = usePlayer()

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Play queue">
        <div className="modal-header">
          <h3 className="modal-title">Queue</h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close queue"><X size={18} /></button>
        </div>
        <div className="modal-body">
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            <button className={`chip ${shuffle ? 'active' : ''}`} onClick={toggleShuffle} aria-pressed={shuffle}><Shuffle size={14} /> Shuffle</button>
            <button className={`chip ${repeat !== 'off' ? 'active' : ''}`} onClick={cycleRepeat}>
              {repeat === 'one' ? <Repeat1 size={14} /> : <Repeat size={14} />} Repeat {repeat === 'off' ? 'off' : repeat === 'all' ? 'all' : 'one'}
            </button>
            {upNext.length > 0 && <button className="chip" style={{ marginLeft: 'auto' }} onClick={clearUpcoming}><Trash2 size={14} /> Clear</button>}
          </div>

          {track && (
            <>
              <div className="form-label" style={{ marginBottom: '0.4rem' }}>Now playing</div>
              <div className="queue-item current">
                <CoverArt src={track.coverURL} size={40} rounded={6} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="truncate" style={{ fontWeight: 600, fontSize: '0.85rem' }}>{track.title}</div>
                  <div className="truncate text-muted" style={{ fontSize: '0.74rem' }}>{track.artistName}</div>
                </div>
              </div>
            </>
          )}

          <div className="form-label" style={{ margin: '1rem 0 0.4rem' }}>Up next {upNext.length ? `(${upNext.length})` : ''}</div>
          {upNext.length === 0 && <p className="text-muted" style={{ fontSize: '0.82rem' }}>Nothing queued. Use “Add to queue” on any song.</p>}
          {upNext.map(({ track: t, index }) => (
            <div key={`${t.id}-${index}`} className="queue-item" onClick={() => jumpTo(index)}>
              <CoverArt src={t.coverURL} size={40} rounded={6} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="truncate" style={{ fontSize: '0.85rem' }}>{t.title}</div>
                <div className="truncate text-muted" style={{ fontSize: '0.74rem' }}>{t.artistName}</div>
              </div>
              <button
                className="btn btn-icon btn-ghost"
                style={{ width: 32, height: 32 }}
                onClick={e => { e.stopPropagation(); removeFromQueue(index) }}
                aria-label={`Remove ${t.title} from queue`}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
