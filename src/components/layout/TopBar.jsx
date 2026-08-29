import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { LogIn, LogOut, Settings, Shield, Download } from 'lucide-react'
import { useState } from 'react'
import AuthModal from '../auth/AuthModal'
import InstallModal from '../ui/InstallModal'
import { useInstallPrompt } from '../../hooks/useInstallPrompt'

export default function TopBar({ title }) {
  const { user, profile, isOwner, signOut } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [showAuth, setShowAuth] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const [showInstall, setShowInstall] = useState(false)
  const { isStandalone } = useInstallPrompt()

  async function handleSignOut() {
    await signOut()
    toast.info('Signed out.')
    navigate('/')
    setShowMenu(false)
  }

  return (
    <>
      <header style={{
        position: 'sticky', top: 0, zIndex: 300,
        background: 'rgba(10,10,20,0.97)',
        backdropFilter: 'blur(20px)',
        borderBottom: '1px solid var(--border)',
        padding: '0.75rem 1rem',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between'
      }}>
        {/* Brand */}
        <Link to="/" style={{ textDecoration: 'none' }}>
          <div style={{ fontFamily: 'var(--font-brand)', fontSize: '0.75rem', fontWeight: 900, letterSpacing: '0.12em', textTransform: 'uppercase', lineHeight: 1.1 }}>
            <span className="glow-text">ShadowVoltix</span>
            <span style={{ color: 'var(--text-secondary)', fontWeight: 400, display: 'block', fontSize: '0.55rem', letterSpacing: '0.2em' }}>
              AUDIO PLATFORM
            </span>
          </div>
        </Link>

        {/* Download App — hidden when already running as installed PWA */}
        {!isStandalone && (
          <button
            onClick={() => setShowInstall(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: '0.35rem',
              padding: '0.35rem 0.65rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'rgba(0,170,255,0.07)',
              color: 'var(--neon-blue)',
              fontSize: '0.72rem',
              fontFamily: 'var(--font-ui)',
              fontWeight: 600,
              letterSpacing: '0.04em',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
            aria-label="Download App"
          >
            <Download size={12} />
            Download App
          </button>
        )}

        {/* Right side */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {isOwner && (
            <Link
              to="/admin"
              className="owner-admin-btn"
            >
              <Shield size={14} />
              <span>🛡️ Owner Admin</span>
            </Link>
          )}
          {user ? (
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setShowMenu(!showMenu)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
              >
                <img
                  src={profile?.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.displayName || 'U')}&background=1a1a2e&color=00aaff&bold=true`}
                  className="avatar avatar-sm"
                  alt={profile?.displayName || 'User'}
                />
              </button>
              {showMenu && (
                <>
                  <div style={{ position: 'fixed', inset: 0, zIndex: 400 }} onClick={() => setShowMenu(false)} />
                  <div style={{ position: 'absolute', right: 0, top: '110%', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '0.5rem', minWidth: 160, zIndex: 401, boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}>
                    <div style={{ padding: '0.5rem', borderBottom: '1px solid var(--border)', marginBottom: '0.25rem' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile?.displayName}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</div>
                    </div>
                    <button
                      onClick={() => { navigate(`/profile/${user.uid}`); setShowMenu(false) }}
                      style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%', padding: '0.5rem', borderRadius: 6, fontSize: '0.85rem', color: 'var(--text-primary)', background: 'none', border: 'none', cursor: 'pointer' }}
                    >
                      <Settings size={14} /> Profile & Settings
                    </button>
                    <button
                      onClick={handleSignOut}
                      style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%', padding: '0.5rem', borderRadius: 6, fontSize: '0.85rem', color: 'var(--danger)', background: 'none', border: 'none', cursor: 'pointer' }}
                    >
                      <LogOut size={14} /> Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button
              className="btn btn-primary"
              style={{ padding: '0.4rem 0.9rem', fontSize: '0.8rem' }}
              onClick={() => setShowAuth(true)}
            >
              <LogIn size={14} /> Sign In
            </button>
          )}
        </div>
      </header>

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
      {showInstall && <InstallModal onClose={() => setShowInstall(false)} />}
    </>
  )
}
