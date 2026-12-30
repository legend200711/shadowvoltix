import { usePlayerActions } from '../../contexts/PlayerContext'

// The single, persistent audio element. It is always mounted (even with no
// track) so playback can start synchronously inside a tap — required by iOS
// Safari and other mobile browsers. All behaviour lives in PlayerContext.
export default function AudioEngine() {
  const { registerAudio } = usePlayerActions()
  return <audio ref={registerAudio} preload="metadata" style={{ display: 'none' }} aria-hidden="true" />
}
