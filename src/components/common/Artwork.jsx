import { memo, useEffect, useRef, useState } from 'react'
import { Disc3 } from 'lucide-react'
import { useSettings } from '../../contexts/SettingsContext'

// Album/track artwork with lazy loading and a lightweight placeholder.
// • Native loading="lazy" where supported, IntersectionObserver otherwise,
//   eager loading as the last resort (very old browsers).
// • Low-Data Mode: only "priority" artwork (now playing, album header) loads.

const nativeLazy = typeof HTMLImageElement !== 'undefined' && 'loading' in HTMLImageElement.prototype
const hasIO = typeof window !== 'undefined' && 'IntersectionObserver' in window

let observer = null
const callbacks = new WeakMap()
function observe(el, cb) {
  if (!observer) {
    observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting || e.intersectionRatio > 0) {
          const fn = callbacks.get(e.target)
          if (fn) { callbacks.delete(e.target); observer.unobserve(e.target); fn() }
        }
      }
    }, { rootMargin: '300px 0px' })
  }
  callbacks.set(el, cb)
  observer.observe(el)
  return () => { callbacks.delete(el); if (observer) observer.unobserve(el) }
}

function Artwork({ src, alt = '', className = '', priority = false, size, rounded = 'md', icon: Icon = Disc3, children }) {
  const { lowData } = useSettings()
  const wrapRef = useRef(null)
  const allowed = !!src && (!lowData || priority)
  const needsObserver = allowed && !priority && !nativeLazy && hasIO
  const [visible, setVisible] = useState(!needsObserver)
  const [loadedSrc, setLoadedSrc] = useState(null)
  const [failedSrc, setFailedSrc] = useState(null)

  useEffect(() => {
    if (!needsObserver || visible || !wrapRef.current) return undefined
    return observe(wrapRef.current, () => setVisible(true))
  }, [needsObserver, visible])

  const showImg = allowed && visible && failedSrc !== src
  const style = size ? { width: size, height: size } : undefined

  return (
    <div ref={wrapRef} className={`artwork artwork--${rounded} ${loadedSrc === src && showImg ? 'is-loaded' : ''} ${className}`} style={style}>
      <div className="artwork__placeholder" aria-hidden="true">
        <Icon size={typeof size === 'number' ? Math.max(16, Math.round(size * 0.36)) : 28} />
      </div>
      {showImg && (
        <img
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
        />
      )}
      {children}
    </div>
  )
}

export default memo(Artwork)
