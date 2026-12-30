import { Suspense, lazy, useEffect } from 'react'
import { HashRouter as BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { PlayerProvider } from './contexts/PlayerContext'
import { ToastProvider } from './contexts/ToastContext'
import { SettingsProvider } from './contexts/SettingsContext'
import { UIProvider } from './contexts/UIContext'
import { NotificationsProvider } from './contexts/NotificationsContext'
import { PlaylistsProvider } from './contexts/PlaylistsContext'
import { StudioProvider } from './contexts/StudioContext'
import HomePage from './pages/HomePage'
import DiscoverPage from './pages/DiscoverPage'
import PlayerPage from './pages/PlayerPage'
import TopBar from './components/layout/TopBar'
import BottomNav from './components/layout/BottomNav'
import GlobalSheets from './components/layout/GlobalSheets'
import MiniPlayer from './components/audio/MiniPlayer'
import AudioEngine from './components/audio/AudioEngine'
import ErrorBoundary from './components/common/ErrorBoundary'
import OfflineBanner from './components/common/OfflineBanner'
import DiagPanel from './components/ui/DiagPanel'
import UpdateBanner from './components/ui/UpdateBanner'
import { useAppVersion } from './hooks/useAppVersion'
import { Shield } from 'lucide-react'
import './styles/global.css'

// Pages that most visitors never open are downloaded on demand.
const ArtistPage = lazy(() => import('./pages/ArtistPage'))
const AlbumPage = lazy(() => import('./pages/AlbumPage'))
const LibraryPage = lazy(() => import('./pages/LibraryPage'))
const PlaylistPage = lazy(() => import('./pages/PlaylistPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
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

/** /profile → your own artist page (or home for guests, as before). */
function MyProfileRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <PageFallback />
  return <Navigate to={user ? `/artist/${user.uid}` : '/'} replace />
}

/** Old /profile/:uid links keep working. */
function LegacyProfileRedirect() {
  const { uid } = useParams()
  return <Navigate to={`/artist/${uid}`} replace />
}

// Listening never waits for sign-in: pages render straight away and only the
// parts that need an account (upload, comments, saving playlists) check auth.
function AppShell() {
  // Global hard update — silently watches Firestore for a new requiredVersion
  useAppVersion()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (typeof window.__svHideSplash === 'function') window.__svHideSplash()
  }, [])

  // PWA shortcut "Upload Studio" opens …/?action=upload
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search)
      if (sp.get('action') === 'upload') {
        sp.delete('action')
        const q = sp.toString()
        window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash)
        navigate('/studio', { replace: true })
      }
    } catch { /* ignore */ }
  }, [navigate])

  // New page → start at the top (the player page scrolls to #comments itself).
  useEffect(() => {
    try { window.scrollTo(0, 0) } catch { /* ignore */ }
  }, [location.pathname])

  return (
    <>
      <AudioEngine />
      <OfflineBanner />
      <TopBar />
      <main id="main" className="app-main">
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/"                               element={<HomePage />} />
              <Route path="/discover"                       element={<DiscoverPage />} />
              <Route path="/search"                         element={<Navigate to="/discover?focus=search" replace />} />
              <Route path="/play/:id"                       element={<PlayerPage />} />
              <Route path="/album/:albumId"                 element={<AlbumPage />} />
              <Route path="/artist/:uid"                    element={<ArtistPage />} />
              <Route path="/profile/:uid"                   element={<LegacyProfileRedirect />} />
              <Route path="/profile"                        element={<MyProfileRedirect />} />
              <Route path="/library"                        element={<LibraryPage />} />
              <Route path="/playlist/local/:playlistId"     element={<PlaylistPage local />} />
              <Route path="/playlist/:uid/:playlistId"      element={<PlaylistPage />} />
              <Route path="/studio"                         element={<StudioPage />} />
              <Route path="/upload"                         element={<Navigate to="/studio" replace />} />
              <Route path="/notifications"                  element={<NotificationsPage />} />
              <Route path="/admin"                          element={<AdminRoute />} />
              <Route path="*"                               element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <MiniPlayer />
      <BottomNav />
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
        <AuthProvider>
          <ToastProvider>
            <UIProvider>
              <NotificationsProvider>
                <PlaylistsProvider>
                  <StudioProvider>
                    <PlayerProvider>
                      <AppShell />
                    </PlayerProvider>
                  </StudioProvider>
                </PlaylistsProvider>
              </NotificationsProvider>
            </UIProvider>
          </ToastProvider>
        </AuthProvider>
      </SettingsProvider>
    </BrowserRouter>
  )
}
