import { useEffect } from 'react'
import { NavList } from './SideNav'
import { BrandMark, IconClose } from '../theme/NavIcons'

// Mobile menu: every destination in one simple list (bottom bar keeps the 5 most used).
export default function NavDrawer({ onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="nav-drawer-overlay" onClick={onClose}>
      <nav className="nav-drawer" aria-label="Menu" onClick={e => e.stopPropagation()}>
        <div className="nav-drawer__head">
          <BrandMark size={30} />
          <span className="glow-text nav-drawer__title">ShadowVoltix</span>
          <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close menu"><IconClose size={18} /></button>
        </div>
        <NavList onNavigate={onClose} className="side-nav__list drawer" />
      </nav>
    </div>
  )
}
