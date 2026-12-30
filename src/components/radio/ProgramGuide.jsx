import { Link } from 'react-router-dom'
import { Radio } from 'lucide-react'
import { useRadio, useRadioClock, useProgramGuide } from '../../contexts/RadioContext'
import { useSettings } from '../../contexts/SettingsContext'
import { formatClock, onAir, totalSeconds } from '../../radio/schedule'
import Artwork from '../common/Artwork'

function clockTime(ms) {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  } catch {
    const d = new Date(ms)
    return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`
  }
}

function NowProgress() {
  const { current } = useRadio()
  const { elapsed } = useRadioClock()
  if (!current) return null
  const d = Number(current.entry.d) || 0
  const pct = d ? Math.min(100, (elapsed / d) * 100) : 0
  return (
    <div className="guide-now__progress">
      <div className="guide-now__bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      <span className="guide-now__time">{formatClock(elapsed)} / {formatClock(d)}</span>
    </div>
  )
}

/** "Now on air", up next and just played — the same for every listener. */
export default function ProgramGuide() {
  const { station, current, power, stationReady } = useRadio()
  const { lowData } = useSettings()
  const { next, played } = useProgramGuide(3)

  if (!stationReady) {
    return <section className="guide guide--loading" aria-busy="true"><div className="spinner" aria-label="Loading the station" /></section>
  }

  const entries = onAir(station)
  if (!current || !entries.length) {
    return (
      <section className="guide">
        <div className="guide-empty">
          <Radio size={22} aria-hidden="true" />
          <div>
            <h2 className="guide__title">The station is getting ready</h2>
            <p className="text-muted">No songs are on air yet. Every song is reviewed by the station before it plays — be one of the first.</p>
            <Link to="/submit" className="btn btn-primary btn-sm">Submit your music</Link>
          </div>
        </div>
      </section>
    )
  }

  const e = current.entry
  const seconds = totalSeconds(entries)
  const minutes = Math.max(1, Math.round(seconds / 60))
  const length = seconds >= 3600 ? `${(seconds / 3600).toFixed(1)} hours` : `${minutes} minute${minutes === 1 ? '' : 's'}`
  return (
    <section className="guide" aria-label="Program guide">
      <div className="guide-now">
        {!lowData && e.cover
          ? <Artwork src={e.cover} alt="" className="guide-now__art" priority />
          : <div className="guide-now__art guide-now__art--plain" aria-hidden="true"><Radio size={26} /></div>}
        <div className="guide-now__info">
          <span className={`live-chip${power ? ' is-on' : ''}`}>● {power ? 'You’re listening live' : 'On air now'}</span>
          <h2 className="guide-now__title">{e.title}</h2>
          <p className="guide-now__artist">{e.artist}{e.album ? <span className="text-muted"> · {e.album}</span> : null}</p>
          <NowProgress />
        </div>
      </div>

      <div className="guide__cols">
        <div className="guide__col">
          <h3 className="guide__heading">Up next</h3>
          {next.length ? (
            <ol className="guide-list">
              {next.map(n => (
                <li key={`${n.entry.id}-${Math.round(n.startsAt)}`} className="guide-list__item">
                  <span className="guide-list__time">{clockTime(n.startsAt)}</span>
                  <span className="guide-list__song"><strong>{n.entry.title}</strong> <span className="text-muted">— {n.entry.artist}</span></span>
                </li>
              ))}
            </ol>
          ) : <p className="text-muted guide__none">More songs coming soon.</p>}
        </div>
        <div className="guide__col">
          <h3 className="guide__heading">Just played</h3>
          {played.length ? (
            <ol className="guide-list">
              {played.map(p => (
                <li key={`${p.id}-${Math.round(p.startsAt)}`} className="guide-list__item">
                  <span className="guide-list__time">{clockTime(p.startsAt)}</span>
                  <span className="guide-list__song"><strong>{p.title}</strong> <span className="text-muted">— {p.artist}</span></span>
                </li>
              ))}
            </ol>
          ) : <p className="text-muted guide__none">You’re tuning in at the start of the show.</p>}
        </div>
      </div>

      <p className="guide__note">
        {entries.length} song{entries.length === 1 ? '' : 's'} on air · {length} of music ·
        every song is approved by the station · <Link to="/submit">Submit yours</Link>
      </p>
    </section>
  )
}
