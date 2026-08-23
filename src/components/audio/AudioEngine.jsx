import { useRef, useEffect } from 'react'
import { usePlayer } from '../../contexts/PlayerContext'

export default function AudioEngine() {
  const {
    track, audioRef,
    onTimeUpdate, onLoadedMetadata, onEnded,
    play, volume, speed
  } = usePlayer()

  // Sync volume and speed whenever they change
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume
      audioRef.current.playbackRate = speed
    }
  }, [volume, speed, audioRef])

  // Auto-play when track changes (only after user action)
  useEffect(() => {
    if (track?.audioURL && audioRef.current) {
      audioRef.current.load()
    }
  }, [track?.audioURL, audioRef])

  if (!track) return null

  return (
    <audio
      ref={audioRef}
      src={track.audioURL}
      preload="metadata"
      onTimeUpdate={onTimeUpdate}
      onLoadedMetadata={onLoadedMetadata}
      onEnded={onEnded}
      style={{ display: 'none' }}
    />
  )
}
