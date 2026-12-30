import { memo, useState } from 'react'
import { useSettings } from '../../contexts/SettingsContext'

// Profile picture with a local initials fallback. Replaces the previous
// ui-avatars.com images, which cost one extra third-party request per avatar.

const COLORS = ['#00aaff', '#00ff88', '#7c3aed', '#22ddff', '#ff3366', '#ffaa00', '#0066cc']

function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '♪'
  const first = Array.from(parts[0])[0] || ''
  const second = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] || '') : ''
  return (first + second).toUpperCase()
}

function colorOf(name) {
  let h = 0
  const s = String(name || '')
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return COLORS[Math.abs(h) % COLORS.length]
}

function Avatar({ src, name, size = 36, className = '', priority = false, style }) {
  const { lowData } = useSettings()
  const [failedSrc, setFailedSrc] = useState(null)
  const showImage = !!src && failedSrc !== src && (!lowData || priority)
  const dim = { width: size, height: size, ...style }

  if (showImage) {
    return (
      <img
        src={src}
        alt={name ? `${name}` : ''}
        className={`avatar ${className}`}
        style={dim}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => setFailedSrc(src)}
      />
    )
  }
  const color = colorOf(name)
  return (
    <span
      className={`avatar avatar--initials ${className}`}
      style={{ ...dim, fontSize: Math.max(10, Math.round(size * 0.4)), color, borderColor: `${color}55` }}
      role="img"
      aria-label={name || 'Profile'}
    >
      {initialsOf(name)}
    </span>
  )
}

export default memo(Avatar)
