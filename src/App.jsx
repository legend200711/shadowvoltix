import { lazy, Suspense } from 'react'
import { HashRouter as BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { PlayerProvider } from './contexts/PlayerContext'
import { ToastProvider } from './contexts/ToastContext'
import { SettingsProvider } from './contexts/SettingsContext'
import { FavoritesProvider } from './contexts/FavoritesContext'
import HomePage from './pages/HomePage'
import DiscoverPage from './pages/DiscoverPage'
import PlayerPage from './pages/PlayerPage'
import ProfilePage from './pages/ProfilePage'
import GlobalModals from './components/layout/GlobalModals'
import SideNav from './components/layout/SideNav'
import MiniPlayer from './components/audio/MiniPlayer'
import AudioEngine from './components/audio/AudioEngine'
import DiagPanel from './components/ui/DiagPanel'
import StormBackdrop from './components/theme/StormBackdrop'
import UpdateBanner from './components/ui/UpdateBanner'
import { useAppVersion } from './hooks/useAppVersion'
import { Shield } from 'lucide-react'
import './styles/global.css'
import './styles/reaper.css'

// Less-used pages are split into their own chunks so the first load stays
// small on older phones. The admin dashboard is only ever downloaded by the owner.
const AdminPage = lazy(() => import('./pages/AdminPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const AlbumPage = lazy(() => import('./pages/AlbumPage'))
const ArtistPage = lazy(() => import('./pages/ArtistPage'))
const LibraryPage = lazy(() => import('./pages/LibraryPage'))
const PlaylistPage = lazy(() => import('./pages/PlaylistPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const AlbumsPage = lazy(() => import('./pages/AlbumsPage'))
const ArtistsPage = lazy(() => import('./pages/ArtistsPage'))
const FavoritesPage = lazy(() => import('./pages/FavoritesPage'))

const PageFallback = () => <div className="page-loading"><div className="spinner" /></div>

const OWNER_EMAIL = 'christijerina46@gmail.com'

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

  return <Suspense fallback={<PageFallback />}><AdminPage /></Suspense>
}

// Gate: don't render any page until Firebase Auth has resolved.
// This prevents ProfilePage from showing "not found" while auth is still initialising.
function AppShell() {
  const { loading } = useAuth()
  // Global hard update — silently watches Firestore for a new requiredVersion
  useAppVersion()

  if (loading) {
    return (
      <div style={{
        position: 'fixed', inset: 0,
        background: 'rgba(1,3,9,0.55)',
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
          SHADOWVOLTIX<br />AUDIO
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
      <SideNav />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          {/* Public — no account needed */}
          <Route path="/"               element={<HomePage />} />
          <Route path="/discover"       element={<DiscoverPage />} />
          <Route path="/play/:id"       element={<PlayerPage />} />
          <Route path="/profile/:uid"   element={<ProfilePage />} />
          <Route path="/profile"        element={<Navigate to="/" replace />} />
          <Route path="/artist/:name"   element={<ArtistPage />} />
          <Route path="/album/:albumId" element={<AlbumPage />} />
          <Route path="/playlist/:uid/:playlistId" element={<PlaylistPage />} />
          <Route path="/library"        element={<LibraryPage />} />
          <Route path="/playlists"      element={<LibraryPage focus="playlists" />} />
          <Route path="/albums"         element={<AlbumsPage />} />
          <Route path="/artists"        element={<ArtistsPage />} />
          <Route path="/favorites"      element={<FavoritesPage />} />
          <Route path="/settings"       element={<SettingsPage />} />
          {/* Account features (pages show a sign-in prompt for guests) */}
          <Route path="/notifications"  element={<NotificationsPage />} />
          <Route path="/admin"          element={<AdminRoute />} />
          <Route path="*"               element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <MiniPlayer />
      <GlobalModals />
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
            <FavoritesProvider>
              <PlayerProvider>
                <AppShell />
              </PlayerProvider>
            </FavoritesProvider>
          </ToastProvider>
        </AuthProvider>
      </SettingsProvider>
    </BrowserRouter>
  )
}
