import { useState } from 'react'

// Lightweight avatar: shows the photo when there is one, otherwise local
// initials. Replaces the old ui-avatars.com image requests (one network
// request per avatar) — better for Low-Data Mode and offline use.
export default function Avatar({ src, name, size = 36, className = '', style, onClick, alt }) {
  const [failed, setFailed] = useState(false)
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase() || '?'
  const common = {
    width: size, height: size, borderRadius: '50%', flexShrink: 0,
    cursor: onClick ? 'pointer' : undefined, ...style,
  }
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt ?? name ?? ''}
        className={`avatar ${className}`}
        style={{ ...common, objectFit: 'cover' }}
        loading="lazy"
        decoding="async"
        width={size}
        height={size}
        onError={() => setFailed(true)}
        onClick={onClick}
      />
    )
  }
  return (
    <div
      className={`avatar avatar-initials ${className}`}
      style={{ ...common, fontSize: Math.max(10, Math.round(size * 0.38)) }}
      onClick={onClick}
      role={onClick ? 'button' : 'img'}
      aria-label={alt ?? name ?? 'avatar'}
    >
      {initials}
    </div>
  )
}
