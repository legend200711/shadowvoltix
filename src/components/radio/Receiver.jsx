import { memo, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Volume2, VolumeX } from 'lucide-react'
import { useRadio, useRadioActions, useRadioClock, tapWord } from '../../contexts/RadioContext'
import { formatClock } from '../../radio/schedule'

// ─────────────────────────────────────────────────────────────────────────────
// The 90s hi-fi receiver: glowing display, analog tuning dial, LED level
// meters, power / volume / mute and the "submit your track" deck button.
// Pure CSS artwork (no images), so it costs nothing to download.
// ─────────────────────────────────────────────────────────────────────────────

const DIAL_MIN = 88
const DIAL_MAX = 108
const DIAL_MARKS = [88, 92, 96, 100, 104, 108]

function dialPosition(freq) {
  const f = parseFloat(freq)
  if (!isFinite(f)) return 3.5
  return Math.max(0, Math.min(100, ((f - DIAL_MIN) / (DIAL_MAX - DIAL_MIN)) * 100))
}

function useWallClock(active) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!active) return undefined
    const id = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(id)
  }, [active])
  return now
}

function wallTime(d) {
  const h = d.getHours()
  const m = String(d.getMinutes()).padStart(2, '0')
  return `${h % 12 || 12}:${m}`
}

const Marquee = memo(function Marquee({ text }) {
  const scroll = text.length > 24
  const style = scroll ? { animationDuration: `${Math.max(9, Math.round(text.length * 0.32))}s` } : undefined
  return (
    <div className={`vfd__marquee${scroll ? ' is-scrolling' : ''}`}>
      <span className="vfd__marquee-text" style={style} title={text}>{text}</span>
    </div>
  )
})


function SongTime() {
  const { current, power, status } = useRadio()
  const { elapsed } = useRadioClock()
  if (!current) return null
  const d = Number(current.entry.d) || 0
  const shown = power && status === 'playing' ? elapsed : Math.max(0, Math.min(d, elapsed))
  return <span className="vfd__time">{formatClock(shown)}<span className="vfd__time-sep">/</span>{formatClock(d)}</span>
}

function Meters({ active }) {
  return (
    <div className={`vfd__meters${active ? ' is-active' : ''}`} aria-hidden="true">
      <div className="meter"><span className="meter__ch">L</span><span className="meter__track"><span className="meter__fill meter__fill--l" /></span></div>
      <div className="meter"><span className="meter__ch">R</span><span className="meter__track"><span className="meter__fill meter__fill--r" /></span></div>
    </div>
  )
}

function Display() {
  const { station, current, power, status, stationReady, stationError, elsewhere } = useRadio()
  const standby = !power
  const clock = useWallClock(standby)
  const freq = station ? station.freq : '88.7'
  const entry = current && current.entry
  const songText = entry ? `${entry.title}${entry.artist ? ` — ${entry.artist}` : ''}${entry.album ? ` · ${entry.album}` : ''}` : ''

  let line = ''
  let sub = ''
  if (standby) {
    line = status === 'blocked' ? `${tapWord().toUpperCase()} ANYWHERE TO TUNE IN`
      : elsewhere ? 'PLAYING IN ANOTHER TAB' : 'PRESS POWER TO LISTEN'
    sub = !stationReady
      ? (stationError ? 'NO SIGNAL — CHECK YOUR CONNECTION' : 'SEARCHING FOR SIGNAL…')
      : entry ? `ON AIR NOW: ${songText}` : 'NO SONGS ON AIR YET'
  } else if (status === 'empty') {
    line = 'NO SIGNAL'
    sub = 'THE STATION IS GETTING READY — NO SONGS ON AIR YET'
  } else if (status === 'offline') {
    line = 'NO SIGNAL'
    sub = 'YOU’RE OFFLINE — THE RADIO WILL RESUME WHEN YOU RECONNECT'
  } else if (status === 'error') {
    line = 'SIGNAL LOST'
    sub = 'RETRYING IN A MOMENT…'
  } else {
    line = status === 'tuning' ? 'TUNING…' : 'NOW PLAYING'
    sub = songText
  }

  return (
    <div className={`vfd${standby ? ' is-standby' : ''}${status === 'tuning' ? ' is-tuning' : ''}`} role="group" aria-label="Radio display">
      <div className="vfd__row vfd__row--top">
        <span className={`vfd__flag${power && status === 'playing' ? ' is-lit' : ''}`}>STEREO</span>
        <span className={`vfd__flag${power && (status === 'playing' || status === 'tuning') ? ' is-lit' : ''}`}>LIVE</span>
        <span className={`vfd__flag${power && status === 'playing' ? ' is-lit' : ''}`}>TUNED</span>
        <span className="vfd__signal" aria-hidden="true">
          {[1, 2, 3, 4, 5].map(i => <i key={i} className={power && (status === 'playing' || (status === 'tuning' && i < 3)) ? 'is-lit' : ''} />)}
        </span>
      </div>

      <div className="vfd__main">
        {standby ? (
          <div className="vfd__digits vfd__digits--clock">{wallTime(clock)}</div>
        ) : (
          <div className="vfd__freq">
            <span className="vfd__band">FM</span>
            <span className="vfd__digits">{freq}</span>
            <span className="vfd__unit">MHz</span>
          </div>
        )}
        <Meters active={power && status === 'playing'} />
      </div>

      <div className="vfd__status">{line}</div>
      <div className="vfd__row vfd__row--text">
        {sub ? <Marquee key={sub} text={sub} /> : null}
      </div>

      <div className="vfd__row vfd__row--bottom">
        <span className="vfd__station">{station ? station.name.toUpperCase() : 'SHADOWVOLTIX FM'}</span>
        {!standby && status !== 'empty' && <SongTime />}
      </div>
    </div>
  )
}

function Dial() {
  const { station, power } = useRadio()
  const pos = dialPosition(station ? station.freq : '88.7')
  return (
    <div className={`dial${power ? ' is-on' : ''}`} aria-hidden="true">
      <div className="dial__scale">
        {DIAL_MARKS.map(m => (
          <span key={m} className="dial__mark" style={{ left: `${((m - DIAL_MIN) / (DIAL_MAX - DIAL_MIN)) * 100}%` }}>{m}</span>
        ))}
        <span className="dial__ticks" />
        <span className="dial__needle" style={{ left: `${power ? pos : 0}%` }} />
      </div>
      <div className="dial__legend"><span>FM</span><span>MHz</span></div>
    </div>
  )
}

function VolumeControl() {
  const { volume, muted, volumeSupported } = useRadio()
  const { setVolume, toggleMute } = useRadioActions()
  return (
    <div className="hifi-volume">
      <button type="button" className="hifi-btn hifi-btn--small" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? 'Unmute' : 'Mute'}>
        {muted || volume === 0 ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
        <span>MUTE</span>
      </button>
      {volumeSupported ? (
        <label className="fader">
          <span className="fader__label">VOLUME</span>
          <input
            type="range" min="0" max="1" step="0.01"
            value={muted ? 0 : volume}
            onChange={e => setVolume(e.target.value)}
            aria-label="Volume"
          />
        </label>
      ) : (
        <span className="fader__note">Use your device’s volume buttons</span>
      )}
    </div>
  )
}

export default function Receiver() {
  const { power, status } = useRadio()
  const { togglePower } = useRadioActions()
  const onAirLamp = power && (status === 'playing' || status === 'tuning')

  return (
    <section className={`receiver${power ? ' is-on' : ''}`} aria-label="ShadowVoltix FM receiver">
      <div className="receiver__top">
        <div className="receiver__brand">
          <span className="receiver__logo">SHADOWVOLTIX</span>
          <span className="receiver__model">SV-9000 · FM STEREO RECEIVER</span>
        </div>
        <span className={`receiver__onair${onAirLamp ? ' is-lit' : ''}`}>ON AIR</span>
      </div>

      <div className="receiver__main">
        <div className="receiver__power">
          <button
            type="button"
            className={`power-btn${power ? ' is-on' : ''}${status === 'blocked' ? ' is-calling' : ''}`}
            onClick={togglePower}
            data-radio-control
            aria-pressed={power}
            aria-label={power ? 'Turn the radio off' : 'Turn the radio on and listen live'}
          >
            <span className="power-btn__led" aria-hidden="true" />
            <span className="power-btn__label">POWER</span>
          </button>
        </div>
        <Display />
      </div>

      <Dial />

      <div className="receiver__controls">
        <VolumeControl />
        <Link to="/submit" className="deck-btn">
          <span className="deck-btn__slot" aria-hidden="true" />
          <span>SUBMIT YOUR TRACK</span>
        </Link>
      </div>
    </section>
  )
}
