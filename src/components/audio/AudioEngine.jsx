import { useEffect } from 'react'
import { usePlayer } from '../../contexts/PlayerContext'
import { useSettings } from '../../contexts/SettingsContext'

// The single <audio> element for the whole app. It stays mounted (even with no
// track) so iOS/Android keep the playback "unlocked" after the first tap, and
// the PlayerContext drives it imperatively. Volume/speed are applied there.
export default function AudioEngine() {
  const {
    audioRef, setPreloadMode,
    onTimeUpdate, onLoadedMetadata, onEnded, onPlay, onPause,
    onWaiting, onPlaying, onCanPlay, onError,
  } = usePlayer()
  const { lowData } = useSettings()

  // Low-Data Mode: don't even fetch metadata until the listener presses play.
  useEffect(() => {
    setPreloadMode(lowData ? 'none' : 'metadata')
  }, [lowData, setPreloadMode])

  return (
    <audio
      ref={audioRef}
      preload="metadata"
      playsInline
      onTimeUpdate={onTimeUpdate}
      onLoadedMetadata={onLoadedMetadata}
      onDurationChange={onLoadedMetadata}
      onEnded={onEnded}
      onPlay={onPlay}
      onPause={onPause}
      onWaiting={onWaiting}
      onStalled={onWaiting}
      onPlaying={onPlaying}
      onCanPlay={onCanPlay}
      onError={onError}
      style={{ display: 'none' }}
    />
  )
}
