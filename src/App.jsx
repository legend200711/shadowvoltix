import { HashRouter as BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { PlayerProvider } from './contexts/PlayerContext'
import { ToastProvider } from './contexts/ToastContext'
import HomePage from './pages/HomePage'
import DiscoverPage from './pages/DiscoverPage'
import PlayerPage from './pages/PlayerPage'
import ProfilePage from './pages/ProfilePage'
import NotificationsPage from './pages/NotificationsPage'
import AdminPage from './pages/AdminPage'
import BottomNav from './components/layout/BottomNav'
import MiniPlayer from './components/audio/MiniPlayer'
import AudioEngine from './components/audio/AudioEngine'
import DiagPanel from './components/ui/DiagPanel'
import './styles/global.css'

// Gate: don't render any page until Firebase Auth has resolved.
// This prevents ProfilePage from showing "not found" while auth is still initialising.
function AppShell() {
  const { loading } = useAuth()

  if (loading) {
    return (
      <div style={{
        position: 'fixed', inset: 0,
        background: 'var(--bg-primary)',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        gap: '1rem', zIndex: 9000
      }}>
        <div style={{
          fontFamily: 'var(--font-brand)',
          fontSize: 'clamp(0.7rem, 3vw, 0.9rem)',
          fontWeight: 900,
          letterSpacing: '0.15em',
          textTransform: 'uppercase',
          color: 'var(--neon-blue)',
          textShadow: '0 0 20px rgba(0,170,255,0.5)',
          textAlign: 'center',
          lineHeight: 1.2
        }}>
          SHADOW NEXUS<br />DJ SYSTEM
        </div>
        <div className="spinner" />
        <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', letterSpacing: '0.1em' }}>
          INITIALIZING…
        </p>
      </div>
    )
  }

  return (
    <>
      <AudioEngine />
      <Routes>
        <Route path="/"               element={<HomePage />} />
        <Route path="/discover"       element={<DiscoverPage />} />
        <Route path="/play/:id"       element={<PlayerPage />} />
        <Route path="/profile/:uid"   element={<ProfilePage />} />
        <Route path="/profile"        element={<Navigate to="/" replace />} />
        <Route path="/notifications"  element={<NotificationsPage />} />
        <Route path="/admin"          element={<AdminPage />} />
        <Route path="*"               element={<Navigate to="/" replace />} />
      </Routes>
      <MiniPlayer />
      <BottomNav />
      <DiagPanel />
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <PlayerProvider>
            <AppShell />
          </PlayerProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
