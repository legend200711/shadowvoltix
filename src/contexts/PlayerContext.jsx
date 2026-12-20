// Global audio player state.
//
// Improvements over the original (same public API is preserved — loadTrack,
// play, pause, togglePlay, seek, changeVolume, changeSpeed, next, prev, …):
//   • The <audio> element is driven imperatively so play() runs inside the
//     user's tap — required by iOS Safari and many older Android browsers.
//   • Buffering indicator, playback error handling and automatic recovery
//     (retry with back-off, resume position, wait for connectivity).
//   • Shuffle, repeat (off / all / one), auto-advance, queue management.
//   • Media Session (lock-screen / notification controls, background playback
//     where the browser allows it).
//   • Time updates are coalesced to ~1/sec so low-end devices aren't forced to
//     re-render the whole app four times per second.
//   • Streams with preload="metadata" (or "none" in Low-Data Mode); nothing is
//     pre-fetched for upcoming tracks and audio is never cached by the SW.
import { createContext, useContext, useState, useRef, useCallback, useEffect } from 'react'
import { onCatalogChange } from '../utils/catalogEvents'
import { recordRecentlyPlayed } from '../utils/recent'

const PlayerContext = createContext(null)

const VOLUME_KEY = 'sv_volume'
const MAX_RETRIES = 3
const STALL_TIMEOUT_MS = 20000

function readVolume() {
  try {
    const v = parseFloat(localStorage.getItem(VOLUME_KEY))
    return isFinite(v) && v >= 0 && v <= 1 ? v : 1
  } catch { return 1 }
}

function shuffled(arr) {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function safePlay(a) {
  try {
    const p = a.play()
    return p && typeof p.then === 'function' ? p : Promise.resolve()
  } catch (e) {
    return Promise.reject(e)
  }
}

export function PlayerProvider({ children }) {
  const [track, setTrack] = useState(null)   // see utils/tracks.postToTrack
  const [playing, setPlaying] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [error, setError] = useState(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(readVolume)
  const [speed, setSpeed] = useState(1)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState('off')   // 'off' | 'all' | 'one'
  const [queue, setQueue] = useState([])
  const [order, setOrder] = useState([])        // play order: indexes into queue
  const [pos, setPos] = useState(0)             // position within order

  const audioRef = useRef(null)
  const trackRef = useRef(null)
  const queueRef = useRef([])
  const orderRef = useRef([])
  const posRef = useRef(0)
  const shuffleRef = useRef(false)
  const repeatRef = useRef('off')
  const speedRef = useRef(1)
  const volumeRef = useRef(volume)
  const wantPlayRef = useRef(false)    // user intends audio to be playing
  const retryRef = useRef(0)
  const lastPosRef = useRef(0)
  const pendingSeekRef = useRef(null)
  const stallTimerRef = useRef(null)
  const waitingOnlineRef = useRef(false)
  const skipTimerRef = useRef(null)
  const preloadModeRef = useRef('metadata')

  const queueIndex = order[pos] ?? 0

  // ── Queue bookkeeping ───────────────────────────────────────────────────────
  const commitQueue = useCallback((q, o, p) => {
    queueRef.current = q
    orderRef.current = o
    posRef.current = p
    setQueue(q)
    setOrder(o)
    setPos(p)
  }, [])

  const buildOrder = useCallback((len, startIdx) => {
    const idx = Array.from({ length: len }, (_, i) => i)
    if (!shuffleRef.current) return { o: idx, p: Math.max(0, startIdx) }
    const rest = shuffled(idx.filter(i => i !== startIdx))
    return { o: startIdx >= 0 ? [startIdx, ...rest] : rest, p: 0 }
  }, [])

  const clearStallTimer = () => {
    if (stallTimerRef.current) { clearTimeout(stallTimerRef.current); stallTimerRef.current = null }
  }

  // ── Core: start a track on the audio element (synchronously, inside the tap) ─
  const startTrack = useCallback((t, autoplay) => {
    clearStallTimer()
    if (skipTimerRef.current) { clearTimeout(skipTimerRef.current); skipTimerRef.current = null }
    trackRef.current = t
    retryRef.current = 0
    lastPosRef.current = 0
    pendingSeekRef.current = null
    waitingOnlineRef.current = false
    wantPlayRef.current = !!autoplay
    if (autoplay && t) recordRecentlyPlayed(t)
    setTrack(t)
    setCurrentTime(0)
    setDuration(t?.duration || 0)
    setError(null)
    setBuffering(!!autoplay)
    setPlaying(false)

    const a = audioRef.current
    if (!a || !t?.audioURL) return
    a.preload = autoplay ? 'metadata' : preloadModeRef.current
    a.src = t.audioURL
    a.defaultPlaybackRate = speedRef.current
    a.playbackRate = speedRef.current
    a.volume = volumeRef.current
    if (autoplay) {
      safePlay(a).catch(err => {
        if (err?.name === 'AbortError') return
        // NotAllowedError: autoplay blocked — wait for the user to press play.
        wantPlayRef.current = false
        setBuffering(false)
      })
    }
  }, [])

  /**
   * loadTrack(track, queueList?, { autoplay }?)
   * Original signature preserved; by default it loads without auto-playing.
   */
  const loadTrack = useCallback((trackObj, queueList = [], opts = {}) => {
    const a = audioRef.current
    if (!trackObj) {
      if (a) { a.pause(); a.removeAttribute('src'); try { a.load() } catch { /* ignore */ } }
      clearStallTimer()
      wantPlayRef.current = false
      trackRef.current = null
      setTrack(null)
      setPlaying(false)
      setBuffering(false)
      setError(null)
      setCurrentTime(0)
      setDuration(0)
      return
    }
    if (queueList.length) {
      const idx = Math.max(0, queueList.findIndex(t => t.id === trackObj.id))
      const { o, p } = buildOrder(queueList.length, idx)
      commitQueue(queueList, o, p)
    } else {
      const existing = queueRef.current.findIndex(t => t.id === trackObj.id)
      if (existing >= 0) {
        const p = orderRef.current.indexOf(existing)
        posRef.current = p >= 0 ? p : 0
        setPos(posRef.current)
      } else {
        commitQueue([trackObj], [0], 0)
      }
    }
    startTrack(trackObj, !!opts.autoplay)
  }, [buildOrder, commitQueue, startTrack])

  /** Load and immediately play (call from a click/tap handler). */
  const playTrack = useCallback((trackObj, queueList = []) => {
    loadTrack(trackObj, queueList, { autoplay: true })
  }, [loadTrack])

  const reloadAtLastPosition = useCallback(() => {
    const a = audioRef.current
    const t = trackRef.current
    if (!a || !t) return
    pendingSeekRef.current = lastPosRef.current
    a.src = t.audioURL
    try { a.load() } catch { /* ignore */ }
    if (wantPlayRef.current) safePlay(a).catch(() => {})
  }, [])

  const play = useCallback(() => {
    const a = audioRef.current
    if (!a || !trackRef.current) return
    wantPlayRef.current = true
    if (error || !a.currentSrc) {
      setError(null)
      retryRef.current = 0
      setBuffering(true)
      if (!a.currentSrc) a.src = trackRef.current.audioURL
      else reloadAtLastPosition()
    }
    safePlay(a).catch(err => {
      if (err?.name !== 'AbortError') { wantPlayRef.current = false; setBuffering(false) }
    })
  }, [error, reloadAtLastPosition])

  const pause = useCallback(() => {
    wantPlayRef.current = false
    clearStallTimer()
    setBuffering(false)
    audioRef.current?.pause()
  }, [])

  const togglePlay = useCallback(() => {
    const a = audioRef.current
    if (a && !a.paused) pause(); else play()
  }, [play, pause])

  const seek = useCallback((ratio) => {
    const a = audioRef.current
    if (!a) return
    const dur = isFinite(a.duration) && a.duration > 0 ? a.duration : duration
    if (!dur) return
    const t = Math.max(0, Math.min(dur, ratio * dur))
    try { a.currentTime = t } catch { pendingSeekRef.current = t }
    lastPosRef.current = t
    setCurrentTime(t)
  }, [duration])

  const changeVolume = useCallback((v) => {
    const val = Math.max(0, Math.min(1, v))
    volumeRef.current = val
    setVolume(val)
    if (audioRef.current) audioRef.current.volume = val
    try { localStorage.setItem(VOLUME_KEY, String(val)) } catch { /* ignore */ }
  }, [])

  const changeSpeed = useCallback((s) => {
    speedRef.current = s
    setSpeed(s)
    if (audioRef.current) {
      audioRef.current.defaultPlaybackRate = s
      audioRef.current.playbackRate = s
    }
  }, [])

  // ── Navigation ──────────────────────────────────────────────────────────────
  // Manual next/prev always wrap (original behaviour). Auto-advance at the end
  // of the queue stops unless repeat = 'all'.
  const advance = useCallback((dir, { auto = false } = {}) => {
    const q = queueRef.current
    const o = orderRef.current
    if (!q.length) return false
    let p = posRef.current + dir
    if (p >= o.length) {
      if (auto && repeatRef.current !== 'all') return false
      p = 0
    } else if (p < 0) {
      p = o.length - 1
    }
    posRef.current = p
    setPos(p)
    startTrack(q[o[p]], true)
    return true
  }, [startTrack])

  const next = useCallback(() => advance(1), [advance])

  const prev = useCallback(() => {
    const a = audioRef.current
    // Like most players: restart the song if we're more than 3s in.
    if (a && a.currentTime > 3) {
      a.currentTime = 0
      setCurrentTime(0)
      if (a.paused) play()
      return
    }
    advance(-1)
  }, [advance, play])

  const jumpTo = useCallback((queueIdx) => {
    const q = queueRef.current
    if (!q[queueIdx]) return
    const p = orderRef.current.indexOf(queueIdx)
    posRef.current = p >= 0 ? p : 0
    setPos(posRef.current)
    startTrack(q[queueIdx], true)
  }, [startTrack])

  const toggleShuffle = useCallback(() => {
    const on = !shuffleRef.current
    shuffleRef.current = on
    setShuffle(on)
    const q = queueRef.current
    if (!q.length) return
    const cur = orderRef.current[posRef.current] ?? 0
    if (on) {
      const rest = shuffled(q.map((_, i) => i).filter(i => i !== cur))
      commitQueue(q, [cur, ...rest], 0)
    } else {
      commitQueue(q, q.map((_, i) => i), cur)
    }
  }, [commitQueue])

  const cycleRepeat = useCallback(() => {
    const nextMode = repeatRef.current === 'off' ? 'all' : repeatRef.current === 'all' ? 'one' : 'off'
    repeatRef.current = nextMode
    setRepeat(nextMode)
  }, [])

  // ── Queue management ────────────────────────────────────────────────────────
  const insertTrack = useCallback((t, qIndex, orderPos) => {
    const q = queueRef.current.slice()
    q.splice(qIndex, 0, t)
    const o = orderRef.current.map(i => (i >= qIndex ? i + 1 : i))
    o.splice(orderPos, 0, qIndex)
    let p = posRef.current
    if (orderPos <= p && trackRef.current) p += 1
    commitQueue(q, o, p)
  }, [commitQueue])

  const addToQueue = useCallback((t) => {
    if (!trackRef.current) { loadTrack(t, [t], { autoplay: true }); return true }
    if (queueRef.current.some(x => x.id === t.id)) return false
    insertTrack(t, queueRef.current.length, orderRef.current.length)
    return true
  }, [insertTrack, loadTrack])

  const playNext = useCallback((t) => {
    if (!trackRef.current) { loadTrack(t, [t], { autoplay: true }); return true }
    if (t.id === trackRef.current.id) return false
    // Remove an existing copy first so it moves rather than duplicates.
    const existing = queueRef.current.findIndex(x => x.id === t.id)
    if (existing >= 0) {
      const q = queueRef.current.filter((_, i) => i !== existing)
      const o = orderRef.current.filter(i => i !== existing).map(i => (i > existing ? i - 1 : i))
      const cur = trackRef.current ? q.findIndex(x => x.id === trackRef.current.id) : 0
      commitQueue(q, o, Math.max(0, o.indexOf(cur)))
    }
    const curIdx = orderRef.current[posRef.current] ?? -1
    insertTrack(t, curIdx + 1, posRef.current + 1)
    return true
  }, [commitQueue, insertTrack, loadTrack])

  const removeFromQueue = useCallback((qIndex) => {
    const q0 = queueRef.current
    if (!q0[qIndex] || q0[qIndex].id === trackRef.current?.id) return
    const q = q0.filter((_, i) => i !== qIndex)
    const o = orderRef.current.filter(i => i !== qIndex).map(i => (i > qIndex ? i - 1 : i))
    const cur = q.findIndex(x => x.id === trackRef.current?.id)
    commitQueue(q, o, Math.max(0, o.indexOf(cur)))
  }, [commitQueue])

  const clearUpcoming = useCallback(() => {
    if (!trackRef.current) { commitQueue([], [], 0); return }
    commitQueue([trackRef.current], [0], 0)
  }, [commitQueue])

  // ── Audio element event handlers (wired up in AudioEngine) ──────────────────
  const onTimeUpdate = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    const ct = a.currentTime
    lastPosRef.current = ct
    // Coalesce to whole seconds → at most ~1 render/sec
    setCurrentTime(prevT => (Math.floor(prevT) === Math.floor(ct) ? prevT : ct))
  }, [])

  const onLoadedMetadata = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    if (isFinite(a.duration) && a.duration > 0) setDuration(a.duration)
    a.playbackRate = speedRef.current
    if (pendingSeekRef.current != null) {
      try { a.currentTime = pendingSeekRef.current } catch { /* ignore */ }
      pendingSeekRef.current = null
    }
  }, [])

  const onPlay = useCallback(() => { setPlaying(true); setError(null) }, [])
  const onPause = useCallback(() => { setPlaying(false) }, [])

  const onWaiting = useCallback(() => {
    if (!wantPlayRef.current) return
    setBuffering(true)
    if (!stallTimerRef.current) {
      stallTimerRef.current = setTimeout(() => {
        stallTimerRef.current = null
        // Still stuck: reload the stream at the same position (once per attempt budget)
        if (wantPlayRef.current && retryRef.current < MAX_RETRIES) {
          retryRef.current += 1
          reloadAtLastPosition()
        }
      }, STALL_TIMEOUT_MS)
    }
  }, [reloadAtLastPosition])

  const onPlaying = useCallback(() => {
    clearStallTimer()
    setBuffering(false)
    setError(null)
    retryRef.current = 0
  }, [])

  const onCanPlay = useCallback(() => {
    if (!wantPlayRef.current) setBuffering(false)
  }, [])

  const onEnded = useCallback(() => {
    const a = audioRef.current
    if (repeatRef.current === 'one' && a) {
      a.currentTime = 0
      safePlay(a).catch(() => {})
      return
    }
    const moved = advance(1, { auto: true })
    if (!moved) {
      wantPlayRef.current = false
      setPlaying(false)
      setBuffering(false)
      setCurrentTime(0)
      lastPosRef.current = 0
      if (a) { try { a.currentTime = 0 } catch { /* ignore */ } }
    }
  }, [advance])

  const onError = useCallback(() => {
    const a = audioRef.current
    if (!a || !trackRef.current || !a.getAttribute('src')) return
    clearStallTimer()
    const code = a.error?.code
    if (!navigator.onLine) {
      waitingOnlineRef.current = true
      setBuffering(false)
      setError('You are offline. Playback will resume when your connection returns.')
      return
    }
    // MEDIA_ERR_SRC_NOT_SUPPORTED (4) is also reported for some network
    // failures, so allow a single retry for it; network/decode errors get more.
    const budget = code === 4 ? 1 : MAX_RETRIES
    if (retryRef.current < budget) {
      retryRef.current += 1
      setBuffering(true)
      const delay = 800 * retryRef.current
      setTimeout(() => { if (trackRef.current) reloadAtLastPosition() }, delay)
      return
    }
    setBuffering(false)
    setPlaying(false)
    setError(code === 4
      ? 'This song can\'t be played on this device or browser (unsupported format or unavailable file).'
      : 'Playback failed. Check your connection and press play to retry.')
    // Keep the music going if the listener was playing through a queue.
    if (wantPlayRef.current && queueRef.current.length > 1 && repeatRef.current !== 'one') {
      skipTimerRef.current = setTimeout(() => { skipTimerRef.current = null; advance(1, { auto: true }) }, 3000)
    }
  }, [advance, reloadAtLastPosition])

  // Resume after connectivity returns
  useEffect(() => {
    function handleOnline() {
      if (waitingOnlineRef.current && trackRef.current) {
        waitingOnlineRef.current = false
        setError(null)
        retryRef.current = 0
        setBuffering(wantPlayRef.current)
        reloadAtLastPosition()
      }
    }
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [reloadAtLastPosition])

  // Drop deleted / hidden songs from the queue as soon as they're removed
  useEffect(() => onCatalogChange(({ type, ids }) => {
    if (type !== 'deleted' || !ids?.length) return
    const gone = new Set(ids)
    if (trackRef.current && gone.has(trackRef.current.id)) loadTrack(null)
    const q0 = queueRef.current
    if (!q0.some(t => gone.has(t.id))) return
    const keepIdx = []
    q0.forEach((t, i) => { if (!gone.has(t.id)) keepIdx.push(i) })
    const remap = new Map(keepIdx.map((oldI, newI) => [oldI, newI]))
    const q = keepIdx.map(i => q0[i])
    const o = orderRef.current.filter(i => remap.has(i)).map(i => remap.get(i))
    const cur = trackRef.current ? q.findIndex(x => x.id === trackRef.current.id) : -1
    commitQueue(q, o, cur >= 0 ? Math.max(0, o.indexOf(cur)) : 0)
  }), [commitQueue, loadTrack])

  // ── Media Session (lock screen / notification / hardware keys) ──────────────
  const actionsRef = useRef({})
  actionsRef.current = { play, pause, next, prev, seek }
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    const set = (action, fn) => { try { ms.setActionHandler(action, fn) } catch { /* unsupported action */ } }
    set('play', () => actionsRef.current.play())
    set('pause', () => actionsRef.current.pause())
    set('nexttrack', () => actionsRef.current.next())
    set('previoustrack', () => actionsRef.current.prev())
    set('seekto', (d) => {
      const a = audioRef.current
      if (a && d?.seekTime != null && isFinite(a.duration)) actionsRef.current.seek(d.seekTime / a.duration)
    })
    return () => ['play', 'pause', 'nexttrack', 'previoustrack', 'seekto'].forEach(x => set(x, null))
  }, [])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    try {
      if (!track) { navigator.mediaSession.metadata = null; return }
      if (typeof window.MediaMetadata !== 'function') return
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: track.title || '',
        artist: track.artistName || track.creatorName || '',
        album: track.albumName || 'ShadowVoltix Audio',
        artwork: track.coverURL ? [{ src: track.coverURL, sizes: '512x512' }] : [],
      })
    } catch { /* ignore */ }
  }, [track])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    try { navigator.mediaSession.playbackState = playing ? 'playing' : (track ? 'paused' : 'none') } catch { /* ignore */ }
  }, [playing, track])

  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return
    const a = audioRef.current
    if (!a || !duration || !isFinite(duration)) return
    try {
      navigator.mediaSession.setPositionState({
        duration, playbackRate: speed, position: Math.min(duration, Math.max(0, currentTime)),
      })
    } catch { /* ignore */ }
    // Only refresh on duration/speed/track changes and seeks, not every tick
  }, [duration, speed, track]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Low-Data Mode hook-in: don't fetch metadata for tracks the user hasn't pressed play on. */
  const setPreloadMode = useCallback((mode) => { preloadModeRef.current = mode }, [])

  const progress = duration ? Math.min(1, currentTime / duration) : 0
  const upNext = order.slice(pos + 1).map(i => ({ track: queue[i], index: i })).filter(x => x.track)

  return (
    <PlayerContext.Provider value={{
      track, playing, buffering, error, progress, currentTime, duration,
      volume, speed, queue, queueIndex, upNext, shuffle, repeat, audioRef,
      loadTrack, playTrack, play, pause, togglePlay, seek,
      changeVolume, changeSpeed, next, prev, jumpTo,
      toggleShuffle, cycleRepeat,
      addToQueue, playNext, removeFromQueue, clearUpcoming,
      setPreloadMode,
      onTimeUpdate, onLoadedMetadata, onEnded, onPlay, onPause,
      onWaiting, onPlaying, onCanPlay, onError,
    }}>
      {children}
    </PlayerContext.Provider>
  )
}

export function usePlayer() {
  const ctx = useContext(PlayerContext)
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider')
  return ctx
}
