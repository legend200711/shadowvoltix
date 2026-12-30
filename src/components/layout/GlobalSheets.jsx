import { lazy, Suspense, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useUI, useUIState } from '../../contexts/UIContext'
import AuthModal from '../auth/AuthModal'

// Rarely opened sheets are split into their own small chunks.
const QueueSheet = lazy(() => import('../audio/QueueSheet'))
const SettingsSheet = lazy(() => import('../settings/SettingsSheet'))
const AddToPlaylistModal = lazy(() => import('../playlists/AddToPlaylistModal'))

/** Renders the app-wide sheets requested through UIContext. */
export default function GlobalSheets() {
  const { auth, playlistTracks, queueOpen, settingsOpen } = useUIState()
  const { closeAuth, closeAddToPlaylist, closeQueue, closeSettings } = useUI()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const lastPath = useRef(pathname)

  // Moving to another page (a link inside a sheet, Back, a shared link…)
  // closes any open sheet so it never covers the new page.
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    closeAuth(); closeAddToPlaylist(); closeQueue(); closeSettings()
  }, [pathname, closeAuth, closeAddToPlaylist, closeQueue, closeSettings])

  // Close the add-to-playlist sheet if the user signs out while it is open.
  useEffect(() => { if (!user && playlistTracks) closeAddToPlaylist() }, [user, playlistTracks, closeAddToPlaylist])

  // Escape closes the top-most sheet (keyboard users / desktop).
  useEffect(() => {
    if (!auth && !playlistTracks && !queueOpen && !settingsOpen) return undefined
    const onKey = e => {
      if (e.key !== 'Escape') return
      if (auth) closeAuth()
      else if (playlistTracks) closeAddToPlaylist()
      else if (queueOpen) closeQueue()
      else if (settingsOpen) closeSettings()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [auth, playlistTracks, queueOpen, settingsOpen, closeAuth, closeAddToPlaylist, closeQueue, closeSettings])

  return (
    <>
      {auth && <AuthModal message={auth.message} onClose={closeAuth} />}
      <Suspense fallback={null}>
        {queueOpen && <QueueSheet />}
        {settingsOpen && <SettingsSheet />}
        {playlistTracks && user && <AddToPlaylistModal />}
      </Suspense>
    </>
  )
}
