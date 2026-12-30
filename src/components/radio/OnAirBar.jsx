import { useLayoutEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Power, Radio } from 'lucide-react'
import { useRadio, useRadioActions, tapWord } from '../../contexts/RadioContext'

/** Slim "on air" strip shown on every page except the radio itself. */
export default function OnAirBar() {
  const { pathname } = useLocation()
  const { station, current, power, status, stationReady } = useRadio()
  const { togglePower } = useRadioActions()
  const ref = useRef(null)
  const visible = pathname !== '/' && stationReady

  // Publish the strip's height (--onair-height) so the Submit bar and the
  // update banner sit above it instead of underneath; .has-onair lets the
  // page end at the strip (it carries its own safe-area padding).
  useLayoutEffect(() => {
    const el = ref.current
    if (!visible || !el) return undefined
    const root = document.documentElement
    const update = () => root.style.setProperty('--onair-height', `${el.offsetHeight}px`)
    update()
    root.classList.add('has-onair')
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      root.style.removeProperty('--onair-height')
      root.classList.remove('has-onair')
    }
  }, [visible])

  if (!visible) return null

  const entry = current && current.entry
  let text = 'No songs on air yet'
  if (entry) text = `${entry.title}${entry.artist ? ` — ${entry.artist}` : ''}`
  if (power && status === 'tuning') text = `Tuning… ${text}`
  if (power && status === 'offline') text = 'Offline — the radio will resume when you reconnect'

  return (
    <div ref={ref} className={`onair-bar${power ? ' is-on' : ''}`} role="region" aria-label="Radio">
      <button
        type="button"
        className={`onair-bar__power${power ? ' is-on' : ''}`}
        onClick={togglePower}
        data-radio-control
        aria-pressed={power}
        aria-label={power ? 'Turn the radio off' : 'Turn the radio on'}
      >
        <Power size={16} aria-hidden="true" />
      </button>
      <Link to="/" className="onair-bar__info">
        <span className={`onair-bar__label${status === 'blocked' ? ' is-waiting' : ''}`}><Radio size={12} aria-hidden="true" /> {station.freq} FM · {power ? 'Listening live' : status === 'blocked' ? `${tapWord()} anywhere to listen` : 'On air'}</span>
        <span className="onair-bar__song truncate">{text}</span>
      </Link>
    </div>
  )
}
