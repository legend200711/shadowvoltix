import { useEffect, useRef, useState } from 'react'
import { usePlayerActions, usePlayerProgress } from '../../contexts/PlayerContext'
import { formatDuration } from '../../utils/media'

function fmt(s) {
  return formatDuration(s) || '0:00'
}

/**
 * Accessible seek bar (native range input) with buffered-range display.
 * Dragging previews the position; the seek is applied on release so a drag
 * does not fire dozens of network range requests.
 */
export default function SeekBar({ compact = false, showTimes = true, fallbackDuration = 0, disabled = false }) {
  const { currentTime, duration, buffered } = usePlayerProgress()
  const { seekTo } = usePlayerActions()
  const [drag, setDrag] = useState(null)
  const dragRef = useRef(null)
  const inputRef = useRef(null)

  const max = duration || Number(fallbackDuration) || 0
  const value = drag != null ? drag : Math.min(currentTime, max || currentTime)
  const pct = max ? Math.min(100, (value / max) * 100) : 0
  const bufPct = max ? Math.min(100, (buffered / max) * 100) : 0

  useEffect(() => {
    const el = inputRef.current
    if (!el) return undefined
    // Native "change" fires on release (pointer) or per step (keyboard).
    const commit = () => {
      const v = dragRef.current != null ? dragRef.current : Number(el.value)
      dragRef.current = null
      setDrag(null)
      if (isFinite(v)) seekTo(v)
    }
    el.addEventListener('change', commit)
    return () => el.removeEventListener('change', commit)
  }, [seekTo])

  return (
    <div className={`seekbar ${compact ? 'seekbar--compact' : ''}`}>
      <div className="seekbar__rail">
        <div className="seekbar__track" aria-hidden="true">
          <div className="seekbar__buffered" style={{ width: `${bufPct}%` }} />
          <div className="seekbar__fill" style={{ width: `${pct}%` }} />
        </div>
        <input
          ref={inputRef}
          type="range"
          className="seekbar__input"
          min={0}
          max={max || 1}
          step="any"
          value={max ? value : 0}
          disabled={disabled || !max}
          onChange={e => {
            const v = Number(e.target.value)
            dragRef.current = v
            setDrag(v)
          }}
          aria-label="Seek"
          aria-valuetext={`${fmt(value)} of ${fmt(max)}`}
        />
      </div>
      {showTimes && (
        <div className="seekbar__times">
          <span>{fmt(value)}</span>
          <span>{max ? fmt(max) : '--:--'}</span>
        </div>
      )}
    </div>
  )
}
