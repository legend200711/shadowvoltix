import { NavLink } from 'react-router-dom'
import { Home, Compass, Plus, Library, User, Shield, LogIn } from 'lucide-react'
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

  return (
    <>
      <nav className="bottom-nav" role="navigation" aria-label="Main navigation">
        <div className="bottom-nav__items">
          <NavLink to="/" className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`} end>
            <Home size={20} />
            <span>Home</span>
          </NavLink>

          <NavLink to="/discover" className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`}>
            <Compass size={20} />
            <span>Discover</span>
          </NavLink>

          {/* Upload */}
          <button
            className="bottom-nav__item"
            style={{ background: 'none', border: 'none', cursor: 'pointer' }}
            onClick={handleUploadClick}
            aria-label="Upload music"
          >
            <div className="bottom-nav__upload">
              <Plus size={24} color="#fff" strokeWidth={2.5} />
            </div>
            <span style={{ marginTop: '0.15rem', color: 'var(--neon-blue)', fontSize: '0.55rem' }}>Upload</span>
          </button>

          <NavLink to="/library" className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`}>
            <Library size={20} />
            <span>Library</span>
          </NavLink>

          {user ? (
            <NavLink
              to={`/profile/${user.uid}`}
              className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`}
            >
              <User size={20} />
              <span>Profile</span>
            </NavLink>
          ) : (
            <button className="bottom-nav__item" style={{ background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setShowAuth(true)}>
              <LogIn size={20} />
              <span>Sign in</span>
            </button>
          )}

          {isOwner && (
            <NavLink to="/admin" className={({ isActive }) => `bottom-nav__item bottom-nav__item--owner ${isActive ? 'active' : ''}`}>
              <Shield size={20} style={{ color: '#a78bfa', filter: 'drop-shadow(0 0 4px #a78bfa88)' }} />
              <span style={{ color: '#a78bfa', fontWeight: 700 }}>Owner</span>
            </NavLink>
          )}
        </div>
      </nav>

      {showUpload && <UploadModal onClose={() => setShowUpload(false)} />}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </>
  )
}
