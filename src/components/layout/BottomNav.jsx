import { NavLink } from 'react-router-dom'
import { Shield } from 'lucide-react'
import { IconHome, IconDiscover, IconUpload, IconLibrary, IconProfile, IconSignIn } from '../theme/NavIcons'
import { OPEN_UPLOAD_EVENT, OPEN_AUTH_EVENT } from './navItems'
import { useAuth } from '../../contexts/AuthContext'
import { useState, useEffect } from 'react'
import UploadModal from '../audio/UploadModal'
import AuthModal from '../auth/AuthModal'

export default function BottomNav() {
  const { user, isOwner } = useAuth()
  const [showUpload, setShowUpload] = useState(false)
  const [showAuth, setShowAuth] = useState(false)

  // PWA home-screen shortcut "Upload" opens ?action=upload (see vite.config manifest)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search)
      if (params.get('action') !== 'upload') return
      if (user) setShowUpload(true); else setShowAuth(true)
      params.delete('action')
      const qs = params.toString()
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash)
    } catch { /* ignore */ }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Uploading genuinely needs an account (creator). Listening never does.
  function handleUploadClick() {
    if (!user) { setShowAuth(true); return }
    setShowUpload(true)
  }

  // The desktop rail and mobile menu open the studio / sign-in through events
  useEffect(() => {
    const up = () => { if (user) setShowUpload(true); else setShowAuth(true) }
    const au = () => setShowAuth(true)
    window.addEventListener(OPEN_UPLOAD_EVENT, up)
    window.addEventListener(OPEN_AUTH_EVENT, au)
    return () => { window.removeEventListener(OPEN_UPLOAD_EVENT, up); window.removeEventListener(OPEN_AUTH_EVENT, au) }
  }, [user])

  return (
    <>
      <nav className="bottom-nav" role="navigation" aria-label="Main navigation">
        <div className="bottom-nav__items">
          <NavLink to="/" className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`} end>
            <IconHome />
            <span>Home</span>
          </NavLink>

          <NavLink to="/discover" className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`}>
            <IconDiscover />
            <span>Discover</span>
          </NavLink>

          {/* Upload */}
          <button
            className="bottom-nav__item bottom-nav__item--upload"
            onClick={handleUploadClick}
            aria-label="Upload music"
          >
            <div className="bottom-nav__upload">
              <IconUpload size={24} />
            </div>
            <span className="bottom-nav__upload-label">Upload</span>
          </button>

          <NavLink to="/library" className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`}>
            <IconLibrary />
            <span>Library</span>
          </NavLink>

          {user ? (
            <NavLink
              to={`/profile/${user.uid}`}
              className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`}
            >
              <IconProfile />
              <span>Profile</span>
            </NavLink>
          ) : (
            <button className="bottom-nav__item" onClick={() => setShowAuth(true)}>
              <IconSignIn />
              <span>Sign in</span>
            </button>
          )}

          {isOwner && (
            <NavLink to="/admin" className={({ isActive }) => `bottom-nav__item bottom-nav__item--owner ${isActive ? 'active' : ''}`}>
              <Shield size={20} />
              <span>Owner</span>
            </NavLink>
          )}
        </div>
      </nav>

      {showUpload && <UploadModal onClose={() => setShowUpload(false)} />}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </>
  )
}
