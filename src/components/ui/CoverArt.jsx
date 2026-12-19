import { useState } from 'react'
import { Music } from 'lucide-react'
import { useSettings } from '../../contexts/SettingsContext'

// Album artwork with native lazy loading and async decoding.
// In Low-Data Mode list artwork is skipped (placeholder only) unless `priority`
// is set — e.g. the big artwork on the player page.
export default function CoverArt({ src, alt = '', size, className = '', style, priority = false, rounded = 8 }) {
  const { lowData } = useSettings()
  const [failed, setFailed] = useState(false)
  const show = src && !failed && (priority || !lowData)
  const box = {
    width: size || '100%', height: size || '100%', borderRadius: rounded,
    flexShrink: 0, overflow: 'hidden', ...style,
  }
  if (!show) {
    return (
      <div className={`cover-placeholder ${className}`} style={box} aria-hidden={!alt}>
        <Music size={size ? Math.max(14, Math.round(size * 0.4)) : 40} />
      </div>
    )
  }
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={{ ...box, objectFit: 'cover', background: 'var(--bg-surface)', display: 'block' }}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      width={typeof size === 'number' ? size : undefined}
      height={typeof size === 'number' ? size : undefined}
      onError={() => setFailed(true)}
    />
  )
}
