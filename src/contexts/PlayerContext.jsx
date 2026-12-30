import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { safeStorage } from '../utils/storage'
import { shuffleKeepingCurrent, restoreOrder, insertAt, removeAt, moveItem, indexAfterMove } from '../utils/queue'
import { addRecentlyPlayed } from '../utils/recentlyPlayed'
import { getArtistName, trackSnapshot } from '../utils/tracks'
import { useSettings } from './SettingsContext'

// ─────────────────────────────────────────────────────────────────────────────
// Player
//
// One persistent <audio> element (rendered by AudioEngine) streams the current
// track only — nothing is pre-downloaded and nothing is cached by the app.
//
// Contexts are split so that the 4×/second progress updates only re-render
// the few components that show progress:
//   usePlayerState()    track, playing, buffering, error, queue, shuffle, repeat…
//   usePlayerProgress() currentTime, duration, progress, buffered
//   usePlayerActions()  stable functions (playTrack, togglePlay, next, …)
//   usePlayer()         everything merged (backwards compatible with old code)
// ─────────────────────────────────────────────────────────────────────────────

const StateContext = createContext(null)
const ProgressContext = createContext(null)
const ActionsContext = createContext(null)
const NowPlayingContext = createContext(null) // { trackId, playing, buffering } — for list rows

const RETRY_DELAYS = [1000, 3000, 7000]
const MAX_AUTO_SKIPS = 3
const SESSION_KEY = 'sv_player_v1'
const VOLUME_KEY = 'sv_volume_v1'
const REPEAT_MODES = ['off', 'all', 'one']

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

function bufferedEnd(a) {
  try {
    const b = a.buffered
    const t = a.currentTime
    for (let i = 0; i < b.length; i++) {
      if (b.start(i) <= t + 0.5 && b.end(i) >= t) return b.end(i)
    }
    return 0
  } catch {
    return 0
  }
}

function playable(t) {
  return !!(t && t.id && t.audioURL)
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

function loadSession() {
  const s = safeStorage.getJSON(SESSION_KEY, null)
  if (!s || !s.track || !playable(s.track)) return null
  const queue = Array.isArray(s.queue) ? s.queue.filter(playable) : []
  let index = queue.findIndex(t => t.id === s.track.id)
  if (index < 0) { queue.unshift(s.track); index = 0 }
  return {
    track: s.track,
    queue,
    index,
    position: Number(s.position) || 0,
    shuffle: !!s.shuffle,
    repeat: REPEAT_MODES.includes(s.repeat) ? s.repeat : 'off',
  }
}

export function PlayerProvider({ children }) {
  const { lowData, liteMode, autoAdvance } = useSettings()

  // ── restored session (paused, nothing downloaded until the user presses play)
  const restored = useRef(undefined)
  if (restored.current === undefined) restored.current = loadSession()
  const r0 = restored.current

  const [track, setTrack] = useState(r0 ? r0.track : null)
  const [queue, setQueue] = useState(r0 ? r0.queue : [])
  const [queueIndex, setQueueIndex] = useState(r0 ? r0.index : 0)
  const [playing, setPlaying] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [error, setError] = useState(null)       // { message, fatal, offline } | null
  const [shuffle, setShuffle] = useState(r0 ? r0.shuffle : false)
  const [repeat, setRepeatState] = useState(r0 ? r0.repeat : 'off')
  const [volume, setVolume] = useState(() => {
    const v = Number(safeStorage.get(VOLUME_KEY))
    return isFinite(v) && v >= 0 && v <= 1 && safeStorage.get(VOLUME_KEY) !== null ? v : 1
  })
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [volumeSupported] = useState(detectVolumeSupport)
  const [progressState, setProgressState] = useState(() => ({
    currentTime: r0 ? r0.position : 0,
    duration: r0 ? Number(r0.track.duration) || 0 : 0,
    buffered: 0,
  }))

  // ── refs mirror state for long-lived event handlers
  const audioRef = useRef(null)
  const trackRef = useRef(track)
  const queueRef = useRef(queue)
  const indexRef = useRef(queueIndex)
  const originalRef = useRef(r0 ? r0.queue : [])
  const shuffleRef = useRef(shuffle)
  const repeatRef = useRef(repeat)
  const speedRef = useRef(1)
  const volumeRef = useRef(volume)
  const settingsRef = useRef({ lowData, liteMode, autoAdvance })
  const wantPlayRef = useRef(false)
  const switchingRef = useRef(false)
  const startAtRef = useRef(r0 ? r0.position : 0)
  const lastTimeRef = useRef(r0 ? r0.position : 0)
  const retryRef = useRef(0)
  const stallCountRef = useRef(0)
  const skipCountRef = useRef(0)
  const timersRef = useRef({ retry: null, stall: null, skip: null, healthy: null })
  const loggedRef = useRef(null)
  const lastEmitRef = useRef(0)
  const awaitingOnlineRef = useRef(false)
  const pendingSrcRef = useRef(r0 ? r0.track : null) // restored track, src applied when audio registers

  useEffect(() => { settingsRef.current = { lowData, liteMode, autoAdvance } }, [lowData, liteMode, autoAdvance])

  // ── helpers ────────────────────────────────────────────────────────────────
  const clearTimer = useCallback(name => {
    const t = timersRef.current
    if (t[name]) { clearTimeout(t[name]); t[name] = null }
  }, [])

  const clearAllTimers = useCallback(() => {
    ['retry', 'stall', 'skip', 'healthy'].forEach(clearTimer)
  }, [clearTimer])

  const setQueueState = useCallback((list, index) => {
    queueRef.current = list
    indexRef.current = index
    setQueue(list)
    setQueueIndex(index)
  }, [])

  const emitProgress = useCallback((force = false) => {
    const a = audioRef.current
    if (!a) return
    if (!force) {
      if (typeof document !== 'undefined' && document.hidden) return
      const now = Date.now()
      const s = settingsRef.current
      const interval = s.liteMode || s.lowData ? 1000 : 250
      if (now - lastEmitRef.current < interval - 40) return
      lastEmitRef.current = now
    }
    const t = trackRef.current
    const d = isFinite(a.duration) && a.duration > 0 ? a.duration : (t ? Number(t.duration) || 0 : 0)
    setProgressState({ currentTime: a.currentTime || 0, duration: d, buffered: bufferedEnd(a) })
  }, [])

  const updatePositionState = useCallback(() => {
    const a = audioRef.current
    try {
      if (a && 'mediaSession' in navigator && navigator.mediaSession.setPositionState && isFinite(a.duration) && a.duration > 0) {
        navigator.mediaSession.setPositionState({
          duration: a.duration,
          playbackRate: a.playbackRate || 1,
          position: Math.min(Math.max(0, a.currentTime || 0), a.duration),
        })
      }
    } catch { /* ignore */ }
  }, [])

  const updateMediaMetadata = useCallback(t => {
    if (!('mediaSession' in navigator)) return
    try {
      if (!t) { navigator.mediaSession.metadata = null; return }
      const useCover = t.coverURL && !settingsRef.current.lowData
      const artwork = useCover
        ? [{ src: t.coverURL, sizes: '512x512', type: imageType(t.coverURL) }]
        : [{ src: iconUrl(192), sizes: '192x192', type: 'image/png' }, { src: iconUrl(512), sizes: '512x512', type: 'image/png' }]
      if (typeof window.MediaMetadata === 'function') {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: t.title || 'Untitled',
          artist: getArtistName(t) || 'ShadowVoltix',
          album: t.albumName || '',
          artwork,
        })
      }
    } catch { /* ignore */ }
  }, [])

  const saveSession = useCallback(() => {
    const t = trackRef.current
    if (!t) { safeStorage.remove(SESSION_KEY); return }
    const a = audioRef.current
    const q = queueRef.current
    const i = indexRef.current
    // keep the stored queue small: up to 50 tracks around the current one
    const start = Math.max(0, i - 10)
    safeStorage.setJSON(SESSION_KEY, {
      track: trackSnapshot(t),
      queue: q.slice(start, start + 50).map(trackSnapshot).filter(Boolean),
      position: a ? Math.floor(a.currentTime || 0) : 0,
      shuffle: shuffleRef.current,
      repeat: repeatRef.current,
    })
  }, [])

  // ── core playback ──────────────────────────────────────────────────────────
  const handlePlayRejection = useRef(null)

  const doPlay = useCallback(() => {
    const a = audioRef.current
    if (!a || !trackRef.current) return
    wantPlayRef.current = true
    if (a.readyState < 3) setBuffering(true)
    let p
    try {
      p = a.play()
    } catch (err) {
      if (handlePlayRejection.current) handlePlayRejection.current(err)
      return
    }
    if (p && typeof p.then === 'function') {
      p.then(undefined, err => handlePlayRejection.current && handlePlayRejection.current(err))
    }
  }, [])

  const applySource = useCallback((t, { autoplay, startAt = 0 }) => {
    const a = audioRef.current
    clearAllTimers()
    retryRef.current = 0
    stallCountRef.current = 0
    awaitingOnlineRef.current = false
    setError(null)
    startAtRef.current = startAt
    lastTimeRef.current = startAt
    lastEmitRef.current = 0
    setProgressState({ currentTime: startAt, duration: Number(t.duration) || 0, buffered: 0 })
    updateMediaMetadata(t)
    if (!a) {
      pendingSrcRef.current = t
      wantPlayRef.current = !!autoplay
      return
    }
    pendingSrcRef.current = null
    switchingRef.current = true
    wantPlayRef.current = !!autoplay
    // Stream on demand: in Low-Data Mode nothing is fetched until play.
    a.preload = settingsRef.current.lowData && !autoplay ? 'none' : 'metadata'
    if (a.src !== t.audioURL) {
      a.src = t.audioURL
    } else {
      try { a.currentTime = startAt } catch { /* not seekable yet */ }
    }
    try {
      a.defaultPlaybackRate = speedRef.current
      a.playbackRate = speedRef.current
    } catch { /* ignore */ }
    if (autoplay) {
      doPlay()
    } else {
      setPlaying(false)
      setBuffering(false)
    }
  }, [clearAllTimers, doPlay, updateMediaMetadata])

  const loadSource = useCallback((t, opts) => {
    trackRef.current = t
    setTrack(t)
    loggedRef.current = null
    if (t) applySource(t, opts)
  }, [applySource])

  const reloadCurrent = useCallback(({ resume, at }) => {
    const a = audioRef.current
    const t = trackRef.current
    if (!a || !t) return
    clearTimer('stall')
    switchingRef.current = true
    startAtRef.current = at || 0
    try {
      a.src = t.audioURL
      a.load()
    } catch { /* ignore */ }
    if (resume) doPlay()
  }, [clearTimer, doPlay])

  const playIndex = useCallback((index, { autoplay = true } = {}) => {
    const t = queueRef.current[index]
    if (!t) return
    indexRef.current = index
    setQueueIndex(index)
    loadSource(t, { autoplay })
  }, [loadSource])

  const handleFailure = useCallback(() => {
    const a = audioRef.current
    if (!a || !trackRef.current) return
    const code = a.error ? a.error.code : 0
    if (code === 1) return // aborted (we replaced the source)
    clearTimer('stall')
    clearTimer('healthy')
    switchingRef.current = false
    lastTimeRef.current = Math.max(lastTimeRef.current, a.currentTime || 0)

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      awaitingOnlineRef.current = true
      setBuffering(false)
      setPlaying(false)
      setError({ message: 'You’re offline. Playback will resume when you reconnect.', offline: true })
      return
    }
    if (retryRef.current < RETRY_DELAYS.length) {
      const delay = RETRY_DELAYS[retryRef.current++]
      setBuffering(true)
      setError({ message: 'Connection problem — retrying…', retrying: true })
      clearTimer('retry')
      timersRef.current.retry = setTimeout(() => {
        timersRef.current.retry = null
        reloadCurrent({ resume: wantPlayRef.current, at: lastTimeRef.current })
      }, delay)
      return
    }
    const resumeWanted = wantPlayRef.current
    wantPlayRef.current = false
    setBuffering(false)
    setPlaying(false)
    setError({
      message: code === 3 || code === 4
        ? 'This track can’t be played on this device, or the file is unavailable.'
        : 'Playback failed. Check your connection and try again.',
      fatal: true,
    })
    const q = queueRef.current
    const i = indexRef.current
    if (resumeWanted && settingsRef.current.autoAdvance && i < q.length - 1 && skipCountRef.current < MAX_AUTO_SKIPS) {
      clearTimer('skip')
      timersRef.current.skip = setTimeout(() => {
        timersRef.current.skip = null
        skipCountRef.current += 1
        playIndex(i + 1, { autoplay: true })
      }, 2500)
    }
  }, [clearTimer, playIndex, reloadCurrent])

  handlePlayRejection.current = err => {
    const name = err && err.name
    if (name === 'AbortError') return // superseded by a newer load
    if (name === 'NotAllowedError') {
      // Autoplay blocked (no user gesture) — wait for the user to press play.
      wantPlayRef.current = false
      setPlaying(false)
      setBuffering(false)
      return
    }
    handleFailure()
  }

  const startStallWatch = useCallback(() => {
    if (timersRef.current.stall) return
    const s = settingsRef.current
    const timeout = s.lowData ? 30000 : 15000
    timersRef.current.stall = setTimeout(() => {
      timersRef.current.stall = null
      const a = audioRef.current
      if (!a || !wantPlayRef.current || a.readyState >= 3) return
      if (navigator.onLine === false) return
      if (stallCountRef.current >= 2) {
        setError({ message: 'Slow connection — still buffering…', retrying: true })
        return
      }
      stallCountRef.current += 1
      lastTimeRef.current = a.currentTime || lastTimeRef.current
      reloadCurrent({ resume: true, at: lastTimeRef.current })
    }, timeout)
  }, [reloadCurrent])

  const handleEnded = useCallback(() => {
    const a = audioRef.current
    const q = queueRef.current
    const i = indexRef.current
    const mode = repeatRef.current
    if (mode === 'one' && a) {
      try { a.currentTime = 0 } catch { /* ignore */ }
      doPlay()
      return
    }
    const s = settingsRef.current
    if ((s.autoAdvance || mode === 'all') && i < q.length - 1) { playIndex(i + 1, { autoplay: true }); return }
    if (mode === 'all' && q.length > 0) { playIndex(0, { autoplay: true }); return }
    wantPlayRef.current = false
    setPlaying(false)
    setBuffering(false)
    lastTimeRef.current = 0
    try { if (a) a.currentTime = 0 } catch { /* ignore */ }
    setProgressState(p => ({ ...p, currentTime: 0 }))
    saveSession()
  }, [doPlay, playIndex, saveSession])

  // ── audio element registration (callback ref from AudioEngine) ─────────────
  const handlersRef = useRef(null)
  handlersRef.current = { handleFailure, handleEnded, startStallWatch, emitProgress, updatePositionState, saveSession }

  const registerAudio = useCallback(el => {
    if (!el) return undefined
    audioRef.current = el
    const H = () => handlersRef.current

    const on = {
      play: () => {
        wantPlayRef.current = true // also covers play started by the OS / native controls
        setPlaying(true)
        try { navigator.mediaSession.playbackState = 'playing' } catch { /* ignore */ }
      },
      playing: () => {
        switchingRef.current = false
        setPlaying(true)
        setBuffering(false)
        setError(null)
        clearTimer('stall')
        clearTimer('skip')
        skipCountRef.current = 0
        clearTimer('healthy')
        timersRef.current.healthy = setTimeout(() => { retryRef.current = 0; stallCountRef.current = 0 }, 15000)
        const t = trackRef.current
        if (t && loggedRef.current !== t.id) {
          loggedRef.current = t.id
          addRecentlyPlayed(t)
        }
        H().updatePositionState()
      },
      pause: () => {
        setPlaying(false)
        if (!switchingRef.current && !el.ended) wantPlayRef.current = false
        clearTimer('stall')
        try { navigator.mediaSession.playbackState = 'paused' } catch { /* ignore */ }
        H().updatePositionState()
        H().saveSession()
      },
      waiting: () => {
        if (wantPlayRef.current) {
          setBuffering(true)
          H().startStallWatch()
        }
      },
      stalled: () => { if (wantPlayRef.current && el.readyState < 3) H().startStallWatch() },
      canplay: () => {
        if (el.paused || el.readyState >= 3) setBuffering(false)
        clearTimer('stall')
      },
      loadedmetadata: () => {
        const at = startAtRef.current
        if (at > 0 && isFinite(el.duration) && at < el.duration - 1) {
          try { el.currentTime = at } catch { /* ignore */ }
        }
        startAtRef.current = 0
        switchingRef.current = false
        H().emitProgress(true)
        H().updatePositionState()
      },
      durationchange: () => H().emitProgress(true),
      timeupdate: () => {
        if (el.currentTime > 0) lastTimeRef.current = el.currentTime
        H().emitProgress(false)
      },
      progress: () => H().emitProgress(false),
      seeked: () => { H().emitProgress(true); H().updatePositionState() },
      ratechange: () => H().updatePositionState(),
      ended: () => H().handleEnded(),
      error: () => H().handleFailure(),
      volumechange: () => setMuted(!!el.muted),
    }
    Object.keys(on).forEach(evt => el.addEventListener(evt, on[evt]))

    // initial element state
    try {
      el.volume = volumeRef.current
      el.defaultPlaybackRate = speedRef.current
      el.playbackRate = speedRef.current
    } catch { /* ignore */ }
    const pending = pendingSrcRef.current
    if (pending) {
      pendingSrcRef.current = null
      el.preload = 'none'
      el.src = pending.audioURL
      updateMediaMetadata(pending)
      if (wantPlayRef.current) doPlay()
    }

    return () => {
      Object.keys(on).forEach(evt => el.removeEventListener(evt, on[evt]))
      if (audioRef.current === el) audioRef.current = null
    }
  }, [clearTimer, doPlay, updateMediaMetadata])

  // ── public actions ─────────────────────────────────────────────────────────
  const prepareQueue = useCallback((t, list) => {
    let arr = (Array.isArray(list) && list.length ? list : [t]).filter(playable)
    let idx = arr.findIndex(x => x.id === t.id)
    if (idx < 0) { arr = [t, ...arr]; idx = 0 }
    originalRef.current = arr
    if (shuffleRef.current) {
      const r = shuffleKeepingCurrent(arr, idx)
      setQueueState(r.list, r.index)
    } else {
      setQueueState(arr, idx)
    }
  }, [setQueueState])

  /** Start playing a track now (call from a click/tap so mobile browsers allow it). */
  const playTrack = useCallback((t, list, opts = {}) => {
    if (!playable(t)) return
    prepareQueue(t, list)
    const a = audioRef.current
    const current = trackRef.current
    if (current && current.id === t.id && a && a.src) {
      setError(null)
      if (opts.restart) { try { a.currentTime = 0 } catch { /* ignore */ } }
      if (a.error) reloadCurrent({ resume: true, at: opts.restart ? 0 : lastTimeRef.current })
      else doPlay()
      return
    }
    skipCountRef.current = 0
    loadSource(t, { autoplay: true, startAt: opts.startAt || 0 })
  }, [prepareQueue, loadSource, doPlay, reloadCurrent])

  /** Load a track without playing it (null closes the player). */
  const loadTrack = useCallback((t, list) => {
    const a = audioRef.current
    if (!t) {
      clearAllTimers()
      wantPlayRef.current = false
      trackRef.current = null
      setTrack(null)
      setPlaying(false)
      setBuffering(false)
      setError(null)
      setQueueState([], 0)
      originalRef.current = []
      setProgressState({ currentTime: 0, duration: 0, buffered: 0 })
      if (a) {
        try { a.pause(); a.removeAttribute('src'); a.load() } catch { /* ignore */ }
      }
      updateMediaMetadata(null)
      safeStorage.remove(SESSION_KEY)
      return
    }
    if (!playable(t)) return
    if (trackRef.current && trackRef.current.id === t.id) {
      if (Array.isArray(list) && list.length) prepareQueue(t, list)
      return
    }
    prepareQueue(t, list)
    loadSource(t, { autoplay: false })
  }, [clearAllTimers, setQueueState, updateMediaMetadata, prepareQueue, loadSource])

  const play = useCallback(() => {
    const a = audioRef.current
    if (!a || !trackRef.current) return
    if (!a.src && trackRef.current) {
      loadSource(trackRef.current, { autoplay: true, startAt: lastTimeRef.current })
      return
    }
    if (a.error || awaitingOnlineRef.current) {
      retryRef.current = 0
      awaitingOnlineRef.current = false
      setError(null)
      reloadCurrent({ resume: true, at: lastTimeRef.current })
      return
    }
    doPlay()
  }, [doPlay, loadSource, reloadCurrent])

  const pause = useCallback(() => {
    wantPlayRef.current = false
    clearTimer('stall')
    clearTimer('skip')
    const a = audioRef.current
    if (a) a.pause()
    setBuffering(false)
  }, [clearTimer])

  // "Wants to play" covers both playing and buffering, so a tap while a track
  // is still loading cancels it instead of queueing another play() call.
  const togglePlay = useCallback(() => {
    if (!audioRef.current) return
    if (wantPlayRef.current) pause()
    else play()
  }, [pause, play])

  const seekTo = useCallback(seconds => {
    const a = audioRef.current
    if (!a || !isFinite(seconds)) return
    const d = isFinite(a.duration) && a.duration > 0 ? a.duration : Number(trackRef.current && trackRef.current.duration) || 0
    const target = Math.max(0, d ? Math.min(seconds, Math.max(0, d - 0.25)) : seconds)
    lastTimeRef.current = target
    if (a.readyState === 0) {
      startAtRef.current = target
      setProgressState(p => ({ ...p, currentTime: target }))
      return
    }
    try { a.currentTime = target } catch { /* ignore */ }
    setProgressState(p => ({ ...p, currentTime: target }))
  }, [])

  const seek = useCallback(ratio => {
    const a = audioRef.current
    const d = a && isFinite(a.duration) && a.duration > 0 ? a.duration : Number(trackRef.current && trackRef.current.duration) || 0
    if (d) seekTo(Math.max(0, Math.min(1, ratio)) * d)
  }, [seekTo])

  const seekBy = useCallback(delta => {
    const a = audioRef.current
    if (a) seekTo((a.currentTime || 0) + delta)
  }, [seekTo])

  const next = useCallback(() => {
    const q = queueRef.current
    if (!q.length) return
    const i = indexRef.current
    playIndex(i + 1 < q.length ? i + 1 : 0, { autoplay: true })
  }, [playIndex])

  const prev = useCallback(() => {
    const a = audioRef.current
    const q = queueRef.current
    if (a && a.currentTime > 3) { seekTo(0); if (a.paused) play(); return }
    if (!q.length) return
    const i = indexRef.current
    playIndex(i > 0 ? i - 1 : q.length - 1, { autoplay: true })
  }, [playIndex, seekTo, play])

  const jumpTo = useCallback(index => playIndex(index, { autoplay: true }), [playIndex])

  const toggleShuffle = useCallback(() => {
    const q = queueRef.current
    const i = indexRef.current
    const current = q[i]
    if (!shuffleRef.current) {
      originalRef.current = q.slice()
      const r = shuffleKeepingCurrent(q, i)
      shuffleRef.current = true
      setShuffle(true)
      setQueueState(r.list, r.index)
    } else {
      // keep tracks added/removed while shuffled
      const inQueue = new Set(q.map(t => t.id))
      const base = originalRef.current.filter(t => inQueue.has(t.id))
      const seen = new Set(base.map(t => t.id))
      const merged = base.concat(q.filter(t => !seen.has(t.id)))
      const r = restoreOrder(merged, current ? current.id : null)
      shuffleRef.current = false
      setShuffle(false)
      setQueueState(r.list, r.index)
    }
  }, [setQueueState])

  const setRepeat = useCallback(mode => {
    const m = REPEAT_MODES.includes(mode) ? mode : 'off'
    repeatRef.current = m
    setRepeatState(m)
  }, [])

  const cycleRepeat = useCallback(() => {
    const nextMode = REPEAT_MODES[(REPEAT_MODES.indexOf(repeatRef.current) + 1) % REPEAT_MODES.length]
    setRepeat(nextMode)
  }, [setRepeat])

  const addToQueue = useCallback(tracks => {
    const list = (Array.isArray(tracks) ? tracks : [tracks]).filter(playable)
    if (!list.length) return 0
    if (!trackRef.current) {
      prepareQueue(list[0], list)
      loadSource(list[0], { autoplay: false })
      return list.length
    }
    const q = queueRef.current
    const existing = new Set(q.map(t => t.id))
    const fresh = list.filter(t => !existing.has(t.id))
    if (!fresh.length) return 0
    setQueueState(q.concat(fresh), indexRef.current)
    originalRef.current = originalRef.current.concat(fresh)
    return fresh.length
  }, [prepareQueue, loadSource, setQueueState])

  const playNext = useCallback(tracks => {
    const list = (Array.isArray(tracks) ? tracks : [tracks]).filter(playable)
    if (!list.length) return 0
    if (!trackRef.current) {
      prepareQueue(list[0], list)
      loadSource(list[0], { autoplay: false })
      return list.length
    }
    const currentId = trackRef.current.id
    const ids = new Set(list.map(t => t.id))
    ids.delete(currentId)
    const fresh = list.filter(t => t.id !== currentId)
    // remove existing copies, then insert right after the current track
    const q = queueRef.current.filter(t => !ids.has(t.id) || t.id === currentId)
    const ci = q.findIndex(t => t.id === currentId)
    setQueueState(insertAt(q, ci + 1, fresh), ci)
    const o = originalRef.current.filter(t => !ids.has(t.id) || t.id === currentId)
    const oi = o.findIndex(t => t.id === currentId)
    originalRef.current = insertAt(o, oi + 1, fresh)
    return fresh.length
  }, [prepareQueue, loadSource, setQueueState])

  const removeFromQueue = useCallback(index => {
    const q = queueRef.current
    const i = indexRef.current
    if (index === i || index < 0 || index >= q.length) return
    const removed = q[index]
    setQueueState(removeAt(q, index), index < i ? i - 1 : i)
    originalRef.current = originalRef.current.filter(t => t.id !== removed.id)
  }, [setQueueState])

  const moveInQueue = useCallback((from, to) => {
    const q = queueRef.current
    if (from === to || from < 0 || to < 0 || from >= q.length || to >= q.length) return
    const list = moveItem(q, from, to)
    setQueueState(list, indexAfterMove(indexRef.current, from, to))
    if (!shuffleRef.current) originalRef.current = list.slice()
  }, [setQueueState])

  const clearQueue = useCallback(() => {
    const t = trackRef.current
    setQueueState(t ? [t] : [], 0)
    originalRef.current = t ? [t] : []
  }, [setQueueState])

  const changeVolume = useCallback(v => {
    const value = Math.max(0, Math.min(1, Number(v) || 0))
    volumeRef.current = value
    setVolume(value)
    safeStorage.set(VOLUME_KEY, String(value))
    const a = audioRef.current
    if (a) {
      a.volume = value
      if (value > 0 && a.muted) a.muted = false
    }
  }, [])

  const toggleMute = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    a.muted = !a.muted
    setMuted(a.muted)
  }, [])

  const changeSpeed = useCallback(s => {
    const value = Number(s) || 1
    speedRef.current = value
    setSpeed(value)
    const a = audioRef.current
    if (a) {
      try { a.defaultPlaybackRate = value; a.playbackRate = value } catch { /* ignore */ }
    }
  }, [])

  const getCurrentTrack = useCallback(() => trackRef.current, [])

  const retry = useCallback(() => {
    retryRef.current = 0
    stallCountRef.current = 0
    awaitingOnlineRef.current = false
    clearTimer('skip')
    setError(null)
    reloadCurrent({ resume: true, at: lastTimeRef.current })
  }, [clearTimer, reloadCurrent])

  // ── global listeners ───────────────────────────────────────────────────────
  // Media Session (lock screen / headset / notification controls)
  const actionsForSession = useRef(null)
  actionsForSession.current = { play, pause, next, prev, seekTo, seekBy }
  useEffect(() => {
    if (!('mediaSession' in navigator)) return undefined
    const A = () => actionsForSession.current
    const handlers = {
      play: () => A().play(),
      pause: () => A().pause(),
      stop: () => A().pause(),
      previoustrack: () => A().prev(),
      nexttrack: () => A().next(),
      seekbackward: d => A().seekBy(-((d && d.seekOffset) || 10)),
      seekforward: d => A().seekBy((d && d.seekOffset) || 10),
      seekto: d => { if (d && isFinite(d.seekTime)) A().seekTo(d.seekTime) },
    }
    Object.keys(handlers).forEach(action => {
      try { navigator.mediaSession.setActionHandler(action, handlers[action]) } catch { /* unsupported action */ }
    })
    return () => {
      Object.keys(handlers).forEach(action => {
        try { navigator.mediaSession.setActionHandler(action, null) } catch { /* ignore */ }
      })
    }
  }, [])

  // Resume after the connection comes back
  useEffect(() => {
    const onOnline = () => {
      if (!trackRef.current) return
      if (awaitingOnlineRef.current || timersRef.current.retry) {
        awaitingOnlineRef.current = false
        clearTimer('retry')
        retryRef.current = 0
        setError(null)
        reloadCurrent({ resume: wantPlayRef.current, at: lastTimeRef.current })
      }
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [clearTimer, reloadCurrent])

  // Refresh progress when the tab becomes visible again; save position when hidden
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) saveSession()
      else emitProgress(true)
    }
    const onHide = () => saveSession()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', onHide)
    }
  }, [emitProgress, saveSession])

  // Persist the session when the track/queue/modes change, and every 15s while playing
  useEffect(() => { saveSession() }, [track, queue, shuffle, repeat, saveSession])
  useEffect(() => {
    if (!playing) return undefined
    const id = setInterval(saveSession, 15000)
    return () => clearInterval(id)
  }, [playing, saveSession])

  // Keep refs in sync with state that can also change through setState
  useEffect(() => { shuffleRef.current = shuffle }, [shuffle])
  useEffect(() => { repeatRef.current = repeat }, [repeat])

  // Clear timers on unmount
  useEffect(() => () => clearAllTimers(), [clearAllTimers])

  // ── context values ─────────────────────────────────────────────────────────
  const actions = useMemo(() => ({
    registerAudio, playTrack, loadTrack, play, pause, togglePlay, seek, seekTo, seekBy,
    next, prev, jumpTo, toggleShuffle, setRepeat, cycleRepeat, addToQueue, playNext,
    removeFromQueue, moveInQueue, clearQueue, changeVolume, toggleMute, changeSpeed, retry,
    getCurrentTrack, audioRef,
  }), [registerAudio, playTrack, loadTrack, play, pause, togglePlay, seek, seekTo, seekBy,
    next, prev, jumpTo, toggleShuffle, setRepeat, cycleRepeat, addToQueue, playNext,
    removeFromQueue, moveInQueue, clearQueue, changeVolume, toggleMute, changeSpeed, retry, getCurrentTrack])

  const state = useMemo(() => ({
    track, playing, buffering, error, queue, queueIndex, shuffle, repeat,
    volume, muted, speed, volumeSupported,
    hasNext: queue.length > 1,
    hasPrev: queue.length > 1,
  }), [track, playing, buffering, error, queue, queueIndex, shuffle, repeat, volume, muted, speed, volumeSupported])

  const trackId = track ? track.id : null
  const nowPlaying = useMemo(() => ({ trackId, playing, buffering }), [trackId, playing, buffering])

  const progress = useMemo(() => ({
    currentTime: progressState.currentTime,
    duration: progressState.duration,
    buffered: progressState.buffered,
    progress: progressState.duration ? Math.min(1, progressState.currentTime / progressState.duration) : 0,
  }), [progressState])

  return (
    <ActionsContext.Provider value={actions}>
      <StateContext.Provider value={state}>
        <NowPlayingContext.Provider value={nowPlaying}>
          <ProgressContext.Provider value={progress}>
            {children}
          </ProgressContext.Provider>
        </NowPlayingContext.Provider>
      </StateContext.Provider>
    </ActionsContext.Provider>
  )
}

function useRequired(ctx, name) {
  const value = useContext(ctx)
  if (!value) throw new Error(`${name} must be used inside PlayerProvider`)
  return value
}

export function usePlayerActions() { return useRequired(ActionsContext, 'usePlayerActions') }
export function usePlayerState() { return useRequired(StateContext, 'usePlayerState') }
export function usePlayerProgress() { return useRequired(ProgressContext, 'usePlayerProgress') }
/** Cheap subscription for lists: which track is current and whether it plays. */
export function useNowPlaying() { return useRequired(NowPlayingContext, 'useNowPlaying') }

/** Backwards-compatible hook: everything in one object (re-renders on progress). */
export function usePlayer() {
  const actions = usePlayerActions()
  const state = usePlayerState()
  const progress = usePlayerProgress()
  return useMemo(() => ({ ...actions, ...state, ...progress }), [actions, state, progress])
}
