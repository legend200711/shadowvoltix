// Small "now playing" equaliser. CSS-only animation (disabled in Lite/Low-Data modes).
export default function EqBars({ playing = true, size = 24 }) {
  const scale = size / 24
  return (
    <div className={`eq-bars ${playing ? '' : 'paused'}`} style={{ height: size }} aria-hidden="true">
      {[8, 16, 12, 20, 10].map((h, i) => (
        <div key={i} className="eq-bar" style={{ height: Math.round(h * scale) }} />
      ))}
    </div>
  )
}
