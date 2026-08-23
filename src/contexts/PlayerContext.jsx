import { createContext, useContext, useState, useRef, useCallback } from 'react'

const PlayerContext = createContext(null)

export function PlayerProvider({ children }) {
  const [track, setTrack] = useState(null)   // { id, title, creatorName, photoURL, coverURL, audioURL }
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0) // 0-1
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [speed, setSpeed] = useState(1)
  const [queue, setQueue] = useState([])
  const [queueIndex, setQueueIndex] = useState(0)
  const audioRef = useRef(null)

  const loadTrack = useCallback((trackObj, queueList = []) => {
    if (audioRef.current) {
      audioRef.current.pause()
    }
    // Allow null to clear/close the player
    if (!trackObj) {
      setTrack(null)
      setPlaying(false)
      setProgress(0)
      setCurrentTime(0)
      setDuration(0)
      return
    }
    setTrack(trackObj)
    setProgress(0)
    setCurrentTime(0)
    setDuration(0)
    setPlaying(false)
    if (queueList.length) {
      setQueue(queueList)
      const idx = queueList.findIndex(t => t.id === trackObj.id)
      setQueueIndex(idx >= 0 ? idx : 0)
    }
  }, [])

  const play = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.play().then(() => setPlaying(true)).catch(() => {})
    }
  }, [])

  const pause = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      setPlaying(false)
    }
  }, [])

  const togglePlay = useCallback(() => {
    if (playing) pause(); else play()
  }, [playing, play, pause])

  const seek = useCallback((ratio) => {
    if (audioRef.current && duration) {
      audioRef.current.currentTime = ratio * duration
    }
  }, [duration])

  const changeVolume = useCallback((v) => {
    setVolume(v)
    if (audioRef.current) audioRef.current.volume = v
  }, [])

  const changeSpeed = useCallback((s) => {
    setSpeed(s)
    if (audioRef.current) audioRef.current.playbackRate = s
  }, [])

  const next = useCallback(() => {
    if (!queue.length) return
    const nextIdx = (queueIndex + 1) % queue.length
    setQueueIndex(nextIdx)
    loadTrack(queue[nextIdx], queue)
    setTimeout(() => play(), 100)
  }, [queue, queueIndex, loadTrack, play])

  const prev = useCallback(() => {
    if (!queue.length) return
    const prevIdx = (queueIndex - 1 + queue.length) % queue.length
    setQueueIndex(prevIdx)
    loadTrack(queue[prevIdx], queue)
    setTimeout(() => play(), 100)
  }, [queue, queueIndex, loadTrack, play])

  const onTimeUpdate = useCallback(() => {
    if (audioRef.current) {
      const { currentTime: ct, duration: dur } = audioRef.current
      setCurrentTime(ct)
      setProgress(dur ? ct / dur : 0)
    }
  }, [])

  const onLoadedMetadata = useCallback(() => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration)
    }
  }, [])

  const onEnded = useCallback(() => {
    setPlaying(false)
    setProgress(0)
    setCurrentTime(0)
  }, [])

  return (
    <PlayerContext.Provider value={{
      track, playing, progress, currentTime, duration,
      volume, speed, queue, queueIndex, audioRef,
      loadTrack, play, pause, togglePlay, seek,
      changeVolume, changeSpeed, next, prev,
      onTimeUpdate, onLoadedMetadata, onEnded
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
