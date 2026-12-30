import { Link, useLocation } from 'react-router-dom'
import { Power, Radio } from 'lucide-react'
import { useRadio, useRadioActions } from '../../contexts/RadioContext'

/** Slim "on air" strip shown on every page except the radio itself. */
export default function OnAirBar() {
  const { pathname } = useLocation()
  const { station, current, power, status, stationReady } = useRadio()
  const { togglePower } = useRadioActions()
  if (pathname === '/' || !stationReady) return null

  const entry = current && current.entry
  let text = 'No songs on air yet'
  if (entry) text = `${entry.title}${entry.artist ? ` — ${entry.artist}` : ''}`
  if (power && status === 'tuning') text = `Tuning… ${text}`
  if (power && status === 'offline') text = 'Offline — the radio will resume when you reconnect'

  return (
    <div className={`onair-bar${power ? ' is-on' : ''}`} role="region" aria-label="Radio">
      <button
        type="button"
        className={`onair-bar__power${power ? ' is-on' : ''}`}
        onClick={togglePower}
        aria-pressed={power}
        aria-label={power ? 'Turn the radio off' : 'Turn the radio on'}
      >
        <Power size={16} aria-hidden="true" />
      </button>
      <Link to="/" className="onair-bar__info">
        <span className="onair-bar__label"><Radio size={12} aria-hidden="true" /> {station.freq} FM · {power ? 'Listening live' : 'On air'}</span>
        <span className="onair-bar__song truncate">{text}</span>
      </Link>
    </div>
  )
}
