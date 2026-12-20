import { NavLink, Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { mainNav, settingsNav } from './navItems'
import { BrandMark, IconOwner } from '../theme/NavIcons'

// Desktop / large-tablet navigation rail (≥1024px). Hidden by CSS on smaller
// screens, where the bottom bar + menu drawer take over.
export function NavList({ onNavigate, className = 'side-nav__list' }) {
  const { user, isOwner } = useAuth()
  const items = [...mainNav(user), settingsNav]
  return (
    <ul className={className}>
      {items.map(({ key, label, to, end, action, Icon, accent }) => (
        <li key={key}>
          {to ? (
            <NavLink to={to} end={end} onClick={onNavigate} className={({ isActive }) => `side-nav__item ${isActive ? 'active' : ''}`}>
              <Icon /> <span>{label}</span>
            </NavLink>
          ) : (
            <button type="button" className={`side-nav__item ${accent ? 'accent' : ''}`} onClick={() => { onNavigate?.(); action() }}>
              <Icon /> <span>{label}</span>
            </button>
          )}
        </li>
      ))}
      {isOwner && (
        <li>
          <NavLink to="/admin" onClick={onNavigate} className={({ isActive }) => `side-nav__item owner ${isActive ? 'active' : ''}`}>
            <IconOwner /> <span>Owner Admin</span>
          </NavLink>
        </li>
      )}
    </ul>
  )
}

export default function SideNav() {
  return (
    <nav className="side-nav" aria-label="Sidebar">
      <Link to="/" className="side-nav__brand" aria-label="ShadowVoltix Audio home">
        <BrandMark size={34} />
        <span className="side-nav__brand-text">
          <span className="glow-text">ShadowVoltix</span>
          <small>Audio</small>
        </span>
      </Link>
      <NavList />
      <div className="side-nav__foot">Out of the shadows.</div>
    </nav>
  )
}
