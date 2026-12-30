import { X, Shuffle, Repeat, Repeat1, Trash2, ArrowUp, ArrowDown, ListMusic, Play } from 'lucide-react'
import { usePlayerActions, usePlayerState } from '../../contexts/PlayerContext'
import { useUI } from '../../contexts/UIContext'
import { getArtistName } from '../../utils/tracks'
import { formatDuration } from '../../utils/media'
import EqBars from './EqBars'

export default function QueueSheet() {
  const { queue, queueIndex, track, playing, shuffle, repeat } = usePlayerState()
  const { jumpTo, removeFromQueue, moveInQueue, clearQueue, toggleShuffle, cycleRepeat } = usePlayerActions()
  const { closeQueue } = useUI()

  const upNext = queue.slice(queueIndex + 1)
  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && closeQueue()}>
      <div className="modal sheet" role="dialog" aria-modal="true" aria-label="Playback queue">
        <div className="modal-header">
          <h3 className="sheet__title"><ListMusic size={16} /> Queue</h3>
          <button className="btn btn-icon btn-ghost" onClick={closeQueue} aria-label="Close queue"><X size={18} /></button>
        </div>
        <div className="modal-body">
          <div className="queue-modes">
            <button className={`chip ${shuffle ? 'active' : ''}`} onClick={toggleShuffle} aria-pressed={shuffle}>
              <Shuffle size={14} /> Shuffle {shuffle ? 'on' : 'off'}
            </button>
            <button className={`chip ${repeat !== 'off' ? 'active' : ''}`} onClick={cycleRepeat} aria-label={`Repeat: ${repeat}`}>
              <RepeatIcon size={14} /> Repeat {repeat === 'off' ? 'off' : repeat === 'all' ? 'all' : 'one'}
            </button>
            {upNext.length > 0 && (
              <button className="chip" onClick={clearQueue}><Trash2 size={14} /> Clear up next</button>
            )}
          </div>

          {!track ? (
            <p className="empty-note">Nothing is playing. Tap any song to start listening.</p>
          ) : (
            <>
              <div className="queue-label">Now playing</div>
              <div className="queue-row is-current">
                <div className="queue-row__lead">{playing ? <EqBars playing size={14} /> : <Play size={14} />}</div>
                <div className="queue-row__info">
                  <div className="queue-row__title truncate">{track.title}</div>
                  <div className="queue-row__artist truncate">{getArtistName(track)}</div>
                </div>
                <div className="queue-row__time">{formatDuration(track.duration)}</div>
              </div>

              <div className="queue-label">Up next {upNext.length ? `· ${upNext.length}` : ''}</div>
              {upNext.length === 0 && (
                <p className="empty-note">
                  {repeat === 'all' && queue.length > 1 ? 'The queue will start again from the beginning.' : 'Nothing queued. Use “Add to queue” on any song.'}
                </p>
              )}
              <ol className="queue-list">
                {upNext.map((t, k) => {
                  const index = queueIndex + 1 + k
                  return (
                    <li key={`${t.id}-${index}`} className="queue-row">
                      <button className="queue-row__main" onClick={() => jumpTo(index)} aria-label={`Play ${t.title}`}>
                        <div className="queue-row__lead">{k + 1}</div>
                        <div className="queue-row__info">
                          <div className="queue-row__title truncate">{t.title}</div>
                          <div className="queue-row__artist truncate">{getArtistName(t)}</div>
                        </div>
                      </button>
                      <div className="queue-row__actions">
                        <button className="btn btn-icon btn-ghost" disabled={k === 0} onClick={() => moveInQueue(index, index - 1)} aria-label="Move up"><ArrowUp size={14} /></button>
                        <button className="btn btn-icon btn-ghost" disabled={index === queue.length - 1} onClick={() => moveInQueue(index, index + 1)} aria-label="Move down"><ArrowDown size={14} /></button>
                        <button className="btn btn-icon btn-ghost" onClick={() => removeFromQueue(index)} aria-label="Remove from queue"><X size={14} /></button>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
