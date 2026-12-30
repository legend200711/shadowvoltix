import { Suspense, lazy, useEffect } from 'react'
import { HashRouter as BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { ToastProvider } from './contexts/ToastContext'
import { SettingsProvider } from './contexts/SettingsContext'
import { UIProvider } from './contexts/UIContext'
import { NotificationsProvider } from './contexts/NotificationsContext'
import { StudioProvider } from './contexts/StudioContext'
import { RadioProvider } from './contexts/RadioContext'
import RadioPage from './pages/RadioPage'
import TopBar from './components/layout/TopBar'
import GlobalSheets from './components/layout/GlobalSheets'
import OnAirBar from './components/radio/OnAirBar'
import ErrorBoundary from './components/common/ErrorBoundary'
import OfflineBanner from './components/common/OfflineBanner'
import DiagPanel from './components/ui/DiagPanel'
import UpdateBanner from './components/ui/UpdateBanner'
import StormBackdrop from './components/theme/StormBackdrop'
import { useAppVersion } from './hooks/useAppVersion'
import { Shield } from 'lucide-react'
import './styles/global.css'
import './styles/reaper.css'

// Submitting and the station admin are downloaded only when opened.
const StudioPage = lazy(() => import('./pages/StudioPage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))

const OWNER_EMAIL = 'christijerina46@gmail.com'

function PageFallback() {
  return (
    <div className="page-center" aria-busy="true">
      <div className="spinner" aria-label="Loading" />
    </div>
  )
}

// Protected route: renders AdminPage only for the owner account.
// Any other authenticated or unauthenticated user sees an access-denied screen.
function AdminRoute() {
  const { user, isOwner, loading } = useAuth()

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <div className="spinner" />
      </div>
    )
  }

  // Must be authenticated AND the exact owner email AND have isOwner flag
  if (!user || !isOwner || user.email !== OWNER_EMAIL) {
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', minHeight: '80vh', gap: '1rem',
        padding: '2rem', textAlign: 'center',
      }}>
        <Shield size={40} style={{ color: '#ff3366', opacity: 0.7 }} />
        <div style={{ fontFamily: 'var(--font-brand)', fontSize: '1rem', letterSpacing: '0.12em', color: '#ff3366' }}>
          ACCESS DENIED
        </div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', maxWidth: 300 }}>
          This area is restricted to the site owner only.
          If you believe this is an error, please sign in with the correct account.
        </p>
        <Navigate to="/" replace />
      </div>
    )
  }

  return <AdminPage />
}

// Listening never waits for sign-in: the radio plays straight away and only
// submitting music needs an account.
function AppShell() {
  // Global hard update — silently watches Firestore for a new requiredVersion
  useAppVersion()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (typeof window.__svHideSplash === 'function') window.__svHideSplash()
  }, [])

  // PWA shortcut "Submit music" opens …/?action=upload
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search)
      if (sp.get('action') === 'upload') {
        sp.delete('action')
        const q = sp.toString()
        window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash)
        navigate('/submit', { replace: true })
      }
    } catch { /* ignore */ }
  }, [navigate])

  // New page → start at the top.
  useEffect(() => {
    try { window.scrollTo(0, 0) } catch { /* ignore */ }
  }, [location.pathname])

  return (
    <>
      <OfflineBanner />
      <TopBar />
      <main id="main" className="app-main">
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/"        element={<RadioPage />} />
              <Route path="/submit"  element={<StudioPage />} />
              <Route path="/studio"  element={<Navigate to="/submit" replace />} />
              <Route path="/upload"  element={<Navigate to="/submit" replace />} />
              <Route path="/notifications" element={<Navigate to="/submit?view=mine" replace />} />
              <Route path="/admin"   element={<AdminRoute />} />
              {/* Older links (songs, albums, artists, playlists…) open the radio. */}
              <Route path="*"        element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <OnAirBar />
      <GlobalSheets />
      <UpdateBanner />
      <DiagPanel />
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <SettingsProvider>
        <StormBackdrop />
        <AuthProvider>
          <ToastProvider>
            <UIProvider>
              <NotificationsProvider>
                <StudioProvider>
                  <RadioProvider>
                    <AppShell />
                  </RadioProvider>
                </StudioProvider>
              </NotificationsProvider>
            </UIProvider>
          </ToastProvider>
        </AuthProvider>
      </SettingsProvider>
    </BrowserRouter>
  )
}
