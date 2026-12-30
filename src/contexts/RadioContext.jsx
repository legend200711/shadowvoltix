import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useSettings } from './SettingsContext'
import { safeStorage, sessionFlag } from '../utils/storage'
import { subscribeStation } from '../radio/station'
import { locate, nextAfter, upcoming, recent } from '../radio/schedule'
import { stationNow, syncClock, clockOffset } from '../radio/clock'

// ─────────────────────────────────────────────────────────────────────────────
// The live radio.
//
// One persistent <audio> element plays whatever the shared schedule says is on
// air (see radio/schedule.js), starting mid-song at the live position, so all
// listeners hear the same thing. Nothing is pre-downloaded or cached by the
// app; only the song on air is streamed, straight from the existing storage.
//
// The radio switches itself on when the site opens (unless the listener turned
// that off, switched the radio off in this tab, or another tab is playing).
// Browsers only allow sound after the visitor has interacted with the page, so
// where the browser holds it back, the first tap, click or key press anywhere
// starts it — play() runs inside that event, which iOS requires.
//
// Status: off | tuning | playing | empty (nothing on air) | offline |
//         blocked (the browser wants a tap first) | error (station unreachable)
// ─────────────────────────────────────────────────────────────────────────────

const ActionsContext = createContext(null)
const StateContext = createContext(null)
const ClockContext = createContext(null)

const RETRY_DELAYS = [1500, 4000]  // retries of the song on air before moving on
const OVERRUN_MS = 1500            // a file still playing this long after its slot is cut
const DRIFT_RESEEK_S = 4           // re-seek once if playback is this far from live
const STALL_MS = 15000
const RECOVER_MS = 20000           // every song failing: try again after this
const VOLUME_KEY = 'sv_volume_v1'
const OFF_KEY = 'sv_radio_off_v1'  // this tab: the listener switched the radio off
const AUTOSTART_MS = 250           // other open tabs get this long to say they are playing
const TAB_CHANNEL = 'sv-radio-v1'  // one tab plays the radio at a time
// Events that let a browser start sound; the first one starts a waiting radio.
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']
// 10 ms of silence: played inside the tap when the station has not loaded yet,
// so mobile browsers allow the real song to start a moment later.
const SILENCE = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA=='

function detectVolumeSupport() {
  // iOS ignores programmatic volume (hardware buttons only).
  try {
    const a = document.createElement('audio')
    a.volume = 0.5
    return Math.abs(a.volume - 0.5) < 0.01
  } catch {
    return true
  }
}

function loadVolume() {
  const raw = safeStorage.get(VOLUME_KEY)
  const v = Number(raw)
  return raw !== null && isFinite(v) && v >= 0 && v <= 1 ? v : 1
}

function iconUrl(size) {
  const base = (import.meta.env && import.meta.env.BASE_URL) || '/'
  return `${base}icons/icon-${size}.png`
}

function imageType(url) {
  const u = String(url || '').toLowerCase()
  if (u.includes('.png')) return 'image/png'
  if (u.includes('.webp')) return 'image/webp'
  return 'image/jpeg'
}

export function RadioProvider({ children }) {
  const { lowData, autoplay } = useSettings()
  const [station, setStation] = useState(null)
  const [stationError, setStationError] = useState(null)
  const [power, setPower] = useState(false)
  const [status, setStatus] = useState('off')
  const [current, setCurrent] = useState(null) // slot on air (or playing, when tuned in)
  const [volume, setVolumeState] = useState(loadVolume)
  const [muted, setMuted] = useState(false)
  const [volumeSupported] = useState(detectVolumeSupport)
  const [clock, setClock] = useState(() => ({ now: stationNow(), elapsed: 0 }))
  const [elsewhere, setElsewhere] = useState(false) // another tab is playing the radio
  const [tabId] = useState(() => Math.random().toString(36).slice(2, 10))

  const audioRef = useRef(null)
  const stationRef = useRef(null)
  const powerRef = useRef(false)
  const playingRef = useRef(null)   // slot being played: { entry, startsAt, endsAt, early? }
  const currentRef = useRef(null)
  const switchingRef = useRef(false)
  const reseekedRef = useRef(false)
  const retryRef = useRef(0)
  const skippedRef = useRef(0)
  const timers = useRef({})
  const lowDataRef = useRef(lowData)
  const baseTitle = useRef(typeof document !== 'undefined' ? document.title : '')
  const tunedOffset = useRef(0)
  const waitingRef = useRef(false)      // switched on, but the browser wants a tap first
  const autoplayRef = useRef(autoplay)
  const sinceRef = useRef(0)            // when this tab switched on (the newest tab keeps playing)
  const announcedRef = useRef(false)    // other tabs know this tab is playing
  const otherTabs = useRef(new Map())   // other tabs that are playing: id → since
  const channelRef = useRef(null)
  const unreachableRef = useRef(false)  // the station could not be reached (offline) and has not loaded

  useEffect(() => { lowDataRef.current = lowData }, [lowData])
  useEffect(() => { autoplayRef.current = autoplay }, [autoplay])

  // All behaviour lives in `api`, rebuilt every render and read through a ref,
  // so long-lived listeners always call the latest functions.
  const api = useRef(null)

  const clearTimer = name => {
    if (timers.current[name]) { clearTimeout(timers.current[name]); timers.current[name] = null }
  }
  const clearTimers = () => Object.keys(timers.current).forEach(clearTimer)

  const updateMedia = slot => {
    const entry = slot && slot.entry
    try {
      if (powerRef.current && entry) {
        const st = stationRef.current
        document.title = `${entry.title}${entry.artist ? ` — ${entry.artist}` : ''} · ${st ? st.name : 'ShadowVoltix FM'}`
      } else {
        document.title = baseTitle.current
      }
    } catch { /* ignore */ }
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
    try {
      if (!entry || typeof window.MediaMetadata !== 'function') { navigator.mediaSession.metadata = null; return }
      const st = stationRef.current
      const artwork = entry.cover && !lowDataRef.current
        ? [{ src: entry.cover, sizes: '512x512', type: imageType(entry.cover) }]
        : [{ src: iconUrl(192), sizes: '192x192', type: 'image/png' }, { src: iconUrl(512), sizes: '512x512', type: 'image/png' }]
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: entry.title,
        artist: entry.artist || (st ? st.name : 'ShadowVoltix FM'),
        album: st ? `${st.name} · ${st.freq} FM` : 'ShadowVoltix FM',
        artwork,
      })
    } catch { /* ignore */ }
  }

  const showSlot = slot => {
    currentRef.current = slot
    setCurrent(slot)
    updateMedia(slot)
  }

  const liveOffset = slot => Math.max(0, (stationNow() - slot.startsAt) / 1000)

  const post = msg => {
    try { if (channelRef.current) channelRef.current.postMessage({ ...msg, id: tabId }) } catch { /* ignore */ }
  }

  /** This tab stopped playing: let the other tabs know. */
  const markStopped = () => {
    sinceRef.current = 0
    if (announcedRef.current) { announcedRef.current = false; post({ type: 'stopped' }) }
  }

  const unload = () => {
    const a = audioRef.current
    if (!a) return
    switchingRef.current = true
    try { a.pause(); a.removeAttribute('src'); a.load() } catch { /* ignore */ }
    switchingRef.current = false
  }

  const onPlayRejected = err => {
    const name = err && err.name
    if (name === 'AbortError') return // replaced by a newer source
    if (name === 'NotAllowedError') {
      // The browser wants a tap first (autoplay rules): the next tap, click or
      // key press anywhere starts the radio (see onGesture).
      clearTimers()
      powerRef.current = false
      playingRef.current = null
      waitingRef.current = true
      markStopped()
      setPower(false)
      unload() // nothing downloads while it waits
      setStatus('blocked')
      return
    }
    api.current.handleFailure()
  }

  const doPlay = () => {
    const a = audioRef.current
    if (!a) return
    let p
    try { p = a.play() } catch (err) { onPlayRejected(err); return }
    if (p && typeof p.then === 'function') p.then(undefined, onPlayRejected)
  }

  /** Start (or continue) a slot at its live position. */
  const playSlot = slot => {
    const a = audioRef.current
    if (!a || !slot) return
    clearTimer('retry')
    clearTimer('stall')
    playingRef.current = slot
    reseekedRef.current = false
    tunedOffset.current = clockOffset()
    setStatus('tuning')
    a.preload = 'auto'
    if (a.src !== slot.entry.url) {
      switchingRef.current = true
      a.src = slot.entry.url // the live position is applied on loadedmetadata
    } else {
      api.current.seekLive()
    }
    doPlay()
  }

  const seekLive = () => {
    const a = audioRef.current
    const slot = playingRef.current
    if (!a || !slot) return
    const target = liveOffset(slot)
    const d = isFinite(a.duration) && a.duration > 0 ? a.duration : Number(slot.entry.d)
    if (target >= d - 1) { api.current.advance(); return } // this song is (almost) over
    if (Math.abs((a.currentTime || 0) - target) > 0.75) {
      try { a.currentTime = target } catch { /* not seekable yet */ }
    }
  }

  /** Re-read the schedule and play what is on air now. */
  const retune = () => {
    const slot = locate(stationRef.current, stationNow())
    if (!slot) {
      playingRef.current = null
      unload()
      showSlot(null)
      // No station yet: offline while it can't be reached, otherwise still tuning in.
      setStatus(powerRef.current ? (stationRef.current ? 'empty' : unreachableRef.current ? 'offline' : 'tuning') : 'off')
      return
    }
    showSlot(slot)
    if (powerRef.current) playSlot(slot)
  }

  /** The song ended (or failed): play what comes next on the schedule. */
  const advance = () => {
    const st = stationRef.current
    const cur = playingRef.current
    let slot = locate(st, stationNow())
    if (!slot) { retune(); return }
    if (cur && slot.entry.id === cur.entry.id && Math.abs(slot.startsAt - cur.startsAt) < 1000) {
      // The file finished a little before its slot: start the next song now.
      slot = { ...nextAfter(st, slot), early: true }
    }
    showSlot(slot)
    if (powerRef.current) playSlot(slot)
  }

  const handleFailure = () => {
    if (!powerRef.current || !playingRef.current) return
    clearTimer('stall')
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setStatus('offline'); return }
    if (retryRef.current < RETRY_DELAYS.length) {
      const delay = RETRY_DELAYS[retryRef.current++]
      setStatus('tuning')
      clearTimer('retry')
      timers.current.retry = setTimeout(() => {
        timers.current.retry = null
        const slot = playingRef.current
        const a = audioRef.current
        if (!slot || !a || !powerRef.current) return
        switchingRef.current = true
        try { a.src = slot.entry.url; a.load() } catch { /* ignore */ }
        doPlay()
      }, delay)
      return
    }
    // This song can't be played right now: move on to the next one.
    retryRef.current = 0
    skippedRef.current += 1
    const st = stationRef.current
    const count = st ? st.rotation.length : 0
    if (skippedRef.current > Math.max(3, count)) {
      setStatus('error')
      clearTimer('recover')
      timers.current.recover = setTimeout(() => {
        timers.current.recover = null
        skippedRef.current = 0
        if (powerRef.current) retune()
      }, RECOVER_MS)
      return
    }
    const nxt = nextAfter(st, playingRef.current)
    if (!nxt) { retune(); return }
    const slot = { ...nxt, early: true }
    showSlot(slot)
    playSlot(slot)
  }

  const startStallWatch = () => {
    if (timers.current.stall) return
    timers.current.stall = setTimeout(() => {
      timers.current.stall = null
      const a = audioRef.current
      if (!a || !powerRef.current || !playingRef.current || a.readyState >= 3) return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      // Reload the song and jump back to the live position.
      switchingRef.current = true
      try { a.src = playingRef.current.entry.url; a.load() } catch { /* ignore */ }
      doPlay()
    }, STALL_MS)
  }

  const powerOn = () => {
    const a = audioRef.current
    if (!a) return
    waitingRef.current = false
    sessionFlag.set(OFF_KEY, false)
    if (powerRef.current && playingRef.current && !a.paused) return // already playing
    clearTimers()
    powerRef.current = true
    sinceRef.current = Date.now()
    setPower(true)
    retryRef.current = 0
    skippedRef.current = 0
    // Check the device clock; re-tune if it turns out to be clearly wrong.
    syncClock().then(offset => {
      if (powerRef.current && Math.abs(offset - tunedOffset.current) > 2000) api.current.retune()
    })
    const slot = stationRef.current ? locate(stationRef.current, stationNow()) : null
    if (!slot) {
      // Station still loading (or nothing on air): unlock audio during this tap.
      playingRef.current = null
      const offline = unreachableRef.current || (typeof navigator !== 'undefined' && navigator.onLine === false)
      setStatus(stationRef.current ? 'empty' : offline ? 'offline' : 'tuning')
      try {
        switchingRef.current = true
        a.src = SILENCE
        const p = a.play()
        if (p && p.catch) p.catch(err => { if (err && err.name === 'NotAllowedError') onPlayRejected(err) })
      } catch { /* ignore */ }
      return
    }
    showSlot(slot)
    playSlot(slot)
  }

  const powerOff = () => {
    clearTimers()
    waitingRef.current = false
    powerRef.current = false
    playingRef.current = null
    markStopped()
    setPower(false)
    unload()
    setStatus('off')
    showSlot(stationRef.current ? locate(stationRef.current, stationNow()) : null)
  }

  /** The listener switched the radio off: it stays off on reload in this tab. */
  const switchOff = () => {
    sessionFlag.set(OFF_KEY, true)
    powerOff()
  }

  /** "Not now": stop waiting for a tap, and stay off on reload in this tab. */
  const stayOff = () => {
    if (!waitingRef.current) return
    waitingRef.current = false
    sessionFlag.set(OFF_KEY, true)
    setStatus('off')
  }

  /** The site just opened: switch on by itself, unless the listener said not to. */
  const autoStart = () => {
    if (powerRef.current || waitingRef.current || !autoplayRef.current) return
    if (sessionFlag.get(OFF_KEY) || otherTabs.current.size > 0) return
    powerOn()
  }

  /** The first tap, click or key press anywhere starts a radio that is waiting for one. */
  const onGesture = e => {
    if (!waitingRef.current || !e.isTrusted) return
    // Browsers allow sound from a mouse press, the end of a touch, or a key (not Escape).
    if (e.type === 'pointerdown' && e.pointerType !== 'mouse') return
    if (e.type === 'pointerup' && e.pointerType === 'mouse') return
    if (e.type === 'keydown' && (e.key === 'Escape' || e.key === 'Esc')) return
    const t = e.target
    // The radio's own buttons (and other players) switch the radio themselves.
    const own = t && typeof t.closest === 'function' && t.closest('[data-radio-control], audio, video')
    if (own && (e.type !== 'keydown' || e.key === 'Enter' || e.key === ' ')) return
    powerOn()
  }

  /** Another player on the page started (an admin preview): the radio gives way. */
  const onOtherMedia = e => {
    const el = e.target
    if (el === audioRef.current || !el || el.muted) return
    if (powerRef.current) powerOff()
    else if (waitingRef.current) { waitingRef.current = false; setStatus('off') }
  }

  /** Other open tabs of the site: only one plays the radio at a time. */
  const onTabMessage = msg => {
    if (!msg || !msg.id || msg.id === tabId) return
    if (msg.type === 'hello') {
      if (announcedRef.current) post({ type: 'playing', since: sinceRef.current })
    } else if (msg.type === 'playing') {
      const mine = sinceRef.current
      // Both switched on: the tab switched on last keeps playing.
      if (powerRef.current && mine && (mine > msg.since || (mine === msg.since && tabId > msg.id))) return
      otherTabs.current.set(msg.id, msg.since)
      setElsewhere(true)
      if (powerRef.current) powerOff()
      else if (waitingRef.current) { waitingRef.current = false; setStatus('off') }
    } else if (msg.type === 'stopped') {
      otherTabs.current.delete(msg.id)
      setElsewhere(otherTabs.current.size > 0)
    }
  }

  /** Switched on but the station can't be reached: say so instead of tuning forever. */
  const onStationError = err => {
    if (!err || err.code !== 'unavailable' || stationRef.current) return
    unreachableRef.current = true
    if (powerRef.current) setStatus('offline')
  }

  /** Playback really started: tell the other tabs (once per switch-on). */
  const announce = () => {
    if (announcedRef.current || !powerRef.current) return
    announcedRef.current = true
    post({ type: 'playing', since: sinceRef.current })
  }

  const setVolume = v => {
    const value = Math.max(0, Math.min(1, Number(v) || 0))
    setVolumeState(value)
    safeStorage.set(VOLUME_KEY, String(value))
    const a = audioRef.current
    if (a) {
      a.volume = value
      if (value > 0 && a.muted) a.muted = false
    }
  }

  const toggleMute = () => {
    const a = audioRef.current
    if (!a) return
    a.muted = !a.muted
    setMuted(a.muted)
  }

  /** Station document changed (approval, removal, reorder…). */
  const onStation = st => {
    stationRef.current = st
    unreachableRef.current = false
    const slot = locate(st, stationNow())
    if (!powerRef.current) { showSlot(slot); return }
    if (!slot) { retune(); return }
    const cur = playingRef.current
    if (!cur) { showSlot(slot); playSlot(slot); return } // was waiting for the station
    if (cur.early && slot.endsAt <= cur.startsAt + 1000) return // we're a moment ahead: carry on
    if (cur.entry.id !== slot.entry.id || Math.abs(cur.startsAt - slot.startsAt) > 5000) {
      showSlot(slot)
      playSlot(slot)
      return
    }
    playingRef.current = { ...slot }
    showSlot(slot)
  }

  /** Once a second: clock for the display, roll over to the next song, cut overruns. */
  const tick = () => {
    const now = stationNow()
    const a = audioRef.current
    const playing = playingRef.current
    const slot = currentRef.current
    if (!powerRef.current) {
      if (stationRef.current && (!slot || now >= slot.endsAt)) showSlot(locate(stationRef.current, now))
    } else if (playing && now > playing.endsAt + OVERRUN_MS) {
      advance()
    }
    const shown = currentRef.current
    let elapsed = 0
    if (shown) {
      elapsed = powerRef.current && playing && a && a.currentTime > 0
        ? a.currentTime
        : (now - shown.startsAt) / 1000
      elapsed = Math.max(0, Math.min(Number(shown.entry.d) || 0, elapsed))
    }
    setClock({ now, elapsed })
  }

  api.current = {
    powerOn, powerOff, switchOff, stayOff, autoStart, onGesture, onOtherMedia, onTabMessage, onStationError, announce, markStopped, post,
    retune, advance, seekLive, handleFailure, startStallWatch, onStation, tick, setVolume, toggleMute,
  }

  // ── the station document (one small live document) ───────────────────────
  useEffect(() => {
    let unsub = () => {}
    try {
      unsub = subscribeStation(
        st => { setStationError(null); setStation(st); api.current.onStation(st) },
        err => {
          console.warn('[Radio] station unavailable', err && err.code)
          setStationError(err || new Error('unavailable'))
          api.current.onStationError(err)
        },
      )
    } catch (err) {
      setStationError(err)
    }
    return () => unsub()
  }, [])

  // ── audio element events ─────────────────────────────────────────────────
  useEffect(() => {
    const a = audioRef.current
    if (!a) return undefined
    a.volume = loadVolume()
    const healthy = () => {
      clearTimer('healthy')
      timers.current.healthy = setTimeout(() => { skippedRef.current = 0 }, 10000)
    }
    const on = {
      playing: () => {
        switchingRef.current = false
        const slot = playingRef.current
        if (!slot) return
        retryRef.current = 0
        clearTimer('stall')
        healthy()
        setStatus('playing')
        api.current.announce()
        try { navigator.mediaSession.playbackState = 'playing' } catch { /* ignore */ }
        if (!reseekedRef.current && !slot.early) {
          const target = liveOffset(slot)
          if (Math.abs((a.currentTime || 0) - target) > DRIFT_RESEEK_S) {
            reseekedRef.current = true
            try { a.currentTime = target } catch { /* ignore */ }
          }
        }
      },
      loadedmetadata: () => {
        switchingRef.current = false
        if (playingRef.current) api.current.seekLive()
      },
      waiting: () => {
        if (powerRef.current && playingRef.current) {
          setStatus('tuning')
          api.current.startStallWatch()
        }
      },
      stalled: () => { if (powerRef.current && playingRef.current && a.readyState < 3) api.current.startStallWatch() },
      ended: () => { if (powerRef.current && playingRef.current) api.current.advance() },
      error: () => {
        if (!playingRef.current || !powerRef.current) return
        if (a.error && a.error.code === 1) return // aborted by a newer source
        api.current.handleFailure()
      },
      pause: () => {
        if (switchingRef.current || a.ended || !powerRef.current) return
        // Paused by the system (headphones unplugged, a call, another app…).
        clearTimers()
        powerRef.current = false
        playingRef.current = null
        api.current.markStopped()
        setPower(false)
        setStatus('off')
        try { navigator.mediaSession.playbackState = 'paused' } catch { /* ignore */ }
      },
      volumechange: () => setMuted(!!a.muted),
    }
    Object.keys(on).forEach(ev => a.addEventListener(ev, on[ev]))
    return () => Object.keys(on).forEach(ev => a.removeEventListener(ev, on[ev]))
  }, [])

  // ── clock, visibility, connection ─────────────────────────────────────────
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden && !powerRef.current) return
      api.current.tick()
    }, 1000)
    const onVisible = () => {
      if (document.hidden) return
      api.current.tick()
      // Back from the background: make sure we are still on the live schedule.
      const playing = playingRef.current
      if (powerRef.current && playing && !playing.early) {
        const slot = locate(stationRef.current, stationNow())
        if (slot && slot.entry.id !== playing.entry.id) api.current.retune()
      }
    }
    const onOnline = () => { if (powerRef.current) api.current.retune() }
    const onOffline = () => { if (powerRef.current) setStatus('offline') }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  // ── lock screen / headset controls ───────────────────────────────────────
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return undefined
    const handlers = {
      play: () => api.current.powerOn(),
      pause: () => api.current.switchOff(),
      stop: () => api.current.switchOff(),
      // Live radio: no seeking or skipping.
      seekto: null, seekbackward: null, seekforward: null, previoustrack: null, nexttrack: null,
    }
    Object.keys(handlers).forEach(action => {
      try { navigator.mediaSession.setActionHandler(action, handlers[action]) } catch { /* unsupported */ }
    })
    return () => {
      Object.keys(handlers).forEach(action => {
        try { navigator.mediaSession.setActionHandler(action, null) } catch { /* ignore */ }
      })
    }
  }, [])

  // ── switch on by itself when the site opens ───────────────────────────────
  useEffect(() => {
    const id = setTimeout(() => api.current.autoStart(), AUTOSTART_MS)
    return () => clearTimeout(id)
  }, [])

  // ── the first tap anywhere starts a radio that is waiting for one ────────
  useEffect(() => {
    const opts = { capture: true, passive: true }
    const onGesture = e => api.current.onGesture(e)
    const onPlay = e => api.current.onOtherMedia(e)
    GESTURES.forEach(type => document.addEventListener(type, onGesture, opts))
    document.addEventListener('play', onPlay, true) // media events don't bubble; capture sees them
    return () => {
      GESTURES.forEach(type => document.removeEventListener(type, onGesture, opts))
      document.removeEventListener('play', onPlay, true)
    }
  }, [])

  // ── other open tabs: one plays at a time ──────────────────────────────────
  useEffect(() => {
    if (typeof BroadcastChannel !== 'function') return undefined
    let ch
    try { ch = new BroadcastChannel(TAB_CHANNEL) } catch { return undefined }
    channelRef.current = ch
    ch.onmessage = e => api.current.onTabMessage(e.data)
    api.current.post({ type: 'hello' }) // a tab that is playing answers before autoStart runs
    const bye = () => api.current.markStopped()
    window.addEventListener('pagehide', bye)
    return () => {
      window.removeEventListener('pagehide', bye)
      channelRef.current = null
      try { ch.close() } catch { /* ignore */ }
    }
  }, [])

  useEffect(() => () => clearTimers(), [])

  const actions = useMemo(() => ({
    powerOn: () => api.current.powerOn(),
    powerOff: () => api.current.powerOff(),
    togglePower: () => (powerRef.current ? api.current.switchOff() : api.current.powerOn()),
    stayOff: () => api.current.stayOff(),
    setVolume: v => api.current.setVolume(v),
    toggleMute: () => api.current.toggleMute(),
    retune: () => api.current.retune(),
  }), [])

  const state = useMemo(() => ({
    station, stationError, stationReady: !!station, power, status, current,
    volume, muted, volumeSupported, elsewhere,
  }), [station, stationError, power, status, current, volume, muted, volumeSupported, elsewhere])

  return (
    <ActionsContext.Provider value={actions}>
      <StateContext.Provider value={state}>
        <ClockContext.Provider value={clock}>
          {children}
          <audio ref={audioRef} preload="none" style={{ display: 'none' }} aria-hidden="true" />
        </ClockContext.Provider>
      </StateContext.Provider>
    </ActionsContext.Provider>
  )
}

function useRequired(ctx, name) {
  const v = useContext(ctx)
  if (!v) throw new Error(`${name} must be used inside RadioProvider`)
  return v
}

/** "Tap" on touch screens, "Click" with a mouse: for "… anywhere to listen". */
export function tapWord() {
  try { return window.matchMedia('(any-pointer: coarse)').matches ? 'Tap' : 'Click' } catch { return 'Tap' }
}

export function useRadioActions() { return useRequired(ActionsContext, 'useRadioActions') }
export function useRadio() { return useRequired(StateContext, 'useRadio') }
/** { now, elapsed } — updates once a second; only the clock displays use it. */
export function useRadioClock() { return useRequired(ClockContext, 'useRadioClock') }

/** Up next / just played, recomputed when the song on air changes. */
export function useProgramGuide(count = 3) {
  const { station, current } = useRadio()
  const key = current ? `${current.entry.id}:${Math.round(current.startsAt)}` : 'none'
  return useMemo(() => {
    if (!station || !current) return { next: [], played: [] }
    const at = current.early ? current.startsAt + 1 : stationNow()
    return {
      next: upcoming(station, Math.max(at, current.startsAt + 1), count),
      played: recent(station, Math.max(at, current.startsAt + 1), count),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [station, key, count])
}
