import { memo } from 'react'
import ReaperFigure from './ReaperFigure'

// Layered cinematic background, fixed behind the whole app
// (pointer-events: none, below #root). All motion is CSS transform/opacity on a
// few composited layers — no JavaScript animation loop, no video, no blur filters.
//
//   1. base      — deep black → midnight-blue gradient
//   2. clouds    — storm clouds + blue mist (radial gradients; drift in 'full')
//   3. reaper    — hooded Grim Reaper, dimmed and blended under a dark veil
//   4. rain      — 1–2 tiled rain layers (animated in 'full'/'lite', still in 'static')
//   5. lightning — rare sky flash + bolt (every ~15 s; not in 'static')
//
// Which layers animate is controlled by the <html> class set in
// SettingsContext: atmo-full | atmo-lite | atmo-static | atmo-off.
function StormBackdrop() {
  return (
    <div className="storm" aria-hidden="true">
      <div className="storm__base" />
      <div className="storm__clouds storm__clouds--far" />
      <div className="storm__clouds storm__clouds--near" />
      <div className="storm__reaper">
        <ReaperFigure className="storm__reaper-svg" />
      </div>
      <div className="storm__mist" />
      <div className="storm__rain storm__rain--back" />
      <div className="storm__rain storm__rain--front" />
      <div className="storm__flash" />
      <svg className="storm__bolt" viewBox="0 0 120 400" preserveAspectRatio="none">
        <path d="M70 0 L48 120 L74 118 L36 250 L60 246 L22 400" fill="none" stroke="#bfe9ff" strokeWidth="3" strokeLinejoin="bevel" />
        <path d="M70 0 L48 120 L74 118 L36 250 L60 246 L22 400" fill="none" stroke="#3aa0ff" strokeWidth="9" strokeLinejoin="bevel" opacity="0.35" />
      </svg>
      <div className="storm__veil" />
    </div>
  )
}

export default memo(StormBackdrop)
