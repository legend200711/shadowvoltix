import { NavLink, useNavigate } from 'react-router-dom'
import { Home, Compass, Plus, Bell, User, Shield } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useState, useEffect } from 'react'
import { collection, query, where, onSnapshot } from 'firebase/firestore'
import { db } from '../../firebase/config'
import UploadModal from '../audio/UploadModal'
import AuthModal from '../auth/AuthModal'

export default function BottomNav() {
  const { user, isOwner } = useAuth()
  const navigate = useNavigate()
  const [showUpload, setShowUpload] = useState(false)
  const [showAuth, setShowAuth] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    if (!user) { setUnreadCount(0); return }
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', user.uid),
      where('read', '==', false)
    )
    const unsub = onSnapshot(q, snap => setUnreadCount(snap.size), () => {})
    return unsub
  }, [user])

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
            aria-label="Upload Sound"
          >
            <div className="bottom-nav__upload">
              <Plus size={24} color="#fff" strokeWidth={2.5} />
            </div>
            <span style={{ marginTop: '0.15rem', color: 'var(--neon-blue)', fontSize: '0.55rem' }}>Upload</span>
          </button>

          <NavLink to="/notifications" className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`} style={{ position: 'relative' }}>
            <div style={{ position: 'relative' }}>
              <Bell size={20} />
              {unreadCount > 0 && (
                <span className="notif-dot" style={{ position: 'absolute', top: -2, right: -2, width: 8, height: 8, borderRadius: '50%', background: 'var(--danger)', border: '1.5px solid var(--bg-primary)' }} />
              )}
            </div>
            <span>Alerts</span>
          </NavLink>

          <NavLink
            to={user ? `/profile/${user.uid}` : '/profile'}
            className={({ isActive }) => `bottom-nav__item ${isActive ? 'active' : ''}`}
          >
            <User size={20} />
            <span>Profile</span>
          </NavLink>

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
