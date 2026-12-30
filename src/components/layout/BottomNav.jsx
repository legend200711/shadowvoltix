import { NavLink, useNavigate } from 'react-router-dom'
import { House, Compass, Plus, Library, User, Shield, Bell, Settings } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useUI } from '../../contexts/UIContext'
import { useUnreadCount } from '../../contexts/NotificationsContext'
import { useStudioStatus } from '../../contexts/StudioContext'

// Mobile: bottom tab bar. Desktop (≥1024px): the same element becomes a
// left sidebar through CSS only, so there is a single navigation component.
export default function BottomNav() {
  const { user, isOwner } = useAuth()
  const { openAuth, openSettings } = useUI()
  const unreadCount = useUnreadCount()
  const studio = useStudioStatus()
  const navigate = useNavigate()

  const cls = extra => ({ isActive }) => `bottom-nav__item ${extra || ''} ${isActive ? 'active' : ''}`

  function handleUploadClick() {
    if (!user) { openAuth('Sign in to upload your music.'); return }
    navigate('/studio')
  }

  function handleProfileClick(e) {
    if (!user) {
      e.preventDefault()
      openAuth('Sign in to set up your artist profile.')
    }
  }

  return (
    <nav className="bottom-nav" role="navigation" aria-label="Main navigation">
      <div className="bottom-nav__brand" aria-hidden="true">
        <span className="glow-text">ShadowVoltix</span>
        <small>AUDIO PLATFORM</small>
      </div>
      <div className="bottom-nav__items">
        <NavLink to="/" className={cls()} end>
          <House size={20} />
          <span>Home</span>
        </NavLink>

        <NavLink to="/discover" className={cls()}>
          <Compass size={20} />
          <span>Discover</span>
        </NavLink>

        <button className="bottom-nav__item bottom-nav__item--upload" onClick={handleUploadClick} aria-label="Upload Studio">
          <div className="bottom-nav__upload">
            <Plus size={24} color="#fff" strokeWidth={2.5} />
            {studio.active > 0 && <span className="bottom-nav__badge">{studio.active}</span>}
          </div>
          <span className="bottom-nav__upload-label">Upload</span>
        </button>

        <NavLink to="/library" className={cls()}>
          <Library size={20} />
          <span>Library</span>
        </NavLink>

        <NavLink to={user ? `/artist/${user.uid}` : '/artist'} className={cls()} onClick={handleProfileClick}>
          <User size={20} />
          <span>{user ? 'Profile' : 'Sign in'}</span>
        </NavLink>

        {user && (
          <NavLink to="/notifications" className={cls('bottom-nav__item--desktop')}>
            <span className="nav-icon-wrap">
              <Bell size={20} />
              {unreadCount > 0 && <span className="notif-dot" />}
            </span>
            <span>Alerts</span>
          </NavLink>
        )}

        <button className="bottom-nav__item bottom-nav__item--desktop" onClick={openSettings}>
          <Settings size={20} />
          <span>Settings</span>
        </button>

        {isOwner && (
          <NavLink to="/admin" className={cls('bottom-nav__item--owner')}>
            <Shield size={20} style={{ color: '#a78bfa' }} />
            <span style={{ color: '#a78bfa', fontWeight: 700 }}>Owner</span>
          </NavLink>
        )}
      </div>
    </nav>
  )
}
