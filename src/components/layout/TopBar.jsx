import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { LogIn, LogOut, Shield, Download, Bell, Settings, Radio, Mic2, UserCog } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { useUI } from '../../contexts/UIContext'
import { useUnreadCount } from '../../contexts/NotificationsContext'
import InstallModal from '../ui/InstallModal'
import Avatar from '../common/Avatar'
import EditProfileModal from '../profile/EditProfileModal'
import { useInstallPrompt } from '../../hooks/useInstallPrompt'
import { BrandMark } from '../theme/NavIcons'

export default function TopBar() {
  const { user, profile, isOwner, signOut, refreshProfile } = useAuth()
  const toast = useToast()
  const { openAuth, openSettings } = useUI()
  const unreadCount = useUnreadCount()
  const navigate = useNavigate()
  const [showMenu, setShowMenu] = useState(false)
  const [showInstall, setShowInstall] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const { isStandalone } = useInstallPrompt()

  async function handleSignOut() {
    setShowMenu(false)
    await signOut()
    toast.info('Signed out.')
    navigate('/')
  }

  const go = path => () => { setShowMenu(false); navigate(path) }
  const name = (profile && (profile.artistName || profile.displayName)) || 'You'

  return (
    <>
      <header className="topbar">
        <Link to="/" className="topbar__brand" aria-label="ShadowVoltix FM — the radio">
          <BrandMark size={28} />
          <span className="topbar__brand-text">
            <span className="glow-text">ShadowVoltix</span>
            <small>FM RADIO</small>
          </span>
        </Link>

        <nav className="topbar__nav" aria-label="Main">
          <NavLink to="/" end className="topbar__link"><Radio size={15} aria-hidden="true" /><span>Radio</span></NavLink>
          <NavLink to="/submit" className="topbar__link"><Mic2 size={15} aria-hidden="true" /><span>Submit</span></NavLink>
        </nav>

        <div className="topbar__actions">
          {!isStandalone && (
            <button className="topbar__install" onClick={() => setShowInstall(true)} aria-label="Install the app">
              <Download size={12} />
              <span>Get app</span>
            </button>
          )}

          {isOwner && (
            <Link to="/admin" className="owner-admin-btn" aria-label="Station admin">
              <Shield size={14} />
              <span>Admin</span>
            </Link>
          )}

          {user && (
            <Link to="/submit?view=mine" className="btn btn-icon btn-ghost topbar__bell" aria-label={unreadCount ? `Station messages (${unreadCount} unread)` : 'Station messages'}>
              <Bell size={18} />
              {unreadCount > 0 && <span className="topbar__count">{unreadCount > 9 ? '9+' : unreadCount}</span>}
            </Link>
          )}

          <button className="btn btn-icon btn-ghost topbar__settings" onClick={openSettings} aria-label="Settings">
            <Settings size={18} />
          </button>

          {user ? (
            <div className="topbar__account">
              <button className="topbar__avatar-btn" onClick={() => setShowMenu(m => !m)} aria-haspopup="menu" aria-expanded={showMenu} aria-label="Account menu">
                <Avatar src={profile && profile.photoURL} name={name} size={34} priority />
              </button>
              {showMenu && (
                <>
                  <div className="click-away" onClick={() => setShowMenu(false)} />
                  <div className="menu-popover" role="menu">
                    <div className="menu-popover__head">
                      <div className="truncate"><strong>{name}</strong></div>
                      <div className="menu-popover__email truncate">{user.email}</div>
                    </div>
                    <button role="menuitem" onClick={go('/submit')}><Mic2 size={14} /> Submit music</button>
                    <button role="menuitem" onClick={go('/submit?view=mine')}><Bell size={14} /> My submissions</button>
                    <button role="menuitem" onClick={() => { setShowMenu(false); setShowProfile(true) }}><UserCog size={14} /> Edit profile</button>
                    <button role="menuitem" onClick={() => { setShowMenu(false); openSettings() }}><Settings size={14} /> Settings</button>
                    <button role="menuitem" className="is-danger" onClick={handleSignOut}><LogOut size={14} /> Sign out</button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button className="btn btn-primary topbar__signin" onClick={() => openAuth()}>
              <LogIn size={14} /> Sign in
            </button>
          )}
        </div>
      </header>

      {showInstall && <InstallModal onClose={() => setShowInstall(false)} />}
      {showProfile && (
        <EditProfileModal
          profile={profile}
          onClose={() => { setShowProfile(false); if (refreshProfile) refreshProfile() }}
        />
      )}
    </>
  )
}
