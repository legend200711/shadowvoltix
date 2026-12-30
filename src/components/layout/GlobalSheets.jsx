import { lazy, Suspense, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useUI, useUIState } from '../../contexts/UIContext'
import AuthModal from '../auth/AuthModal'

// Rarely opened sheets are split into their own small chunks.
const SettingsSheet = lazy(() => import('../settings/SettingsSheet'))

/** Renders the app-wide sheets requested through UIContext. */
export default function GlobalSheets() {
  const { auth, settingsOpen } = useUIState()
  const { closeAuth, closeSettings } = useUI()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const lastPath = useRef(pathname)

  // Moving to another page (a link inside a sheet, Back, a shared link…)
  // closes any open sheet so it never covers the new page.
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    closeAuth(); closeSettings()
  }, [pathname, closeAuth, closeSettings])

  // Escape closes the top-most sheet (keyboard users / desktop).
  useEffect(() => {
    if (!auth && !settingsOpen) return undefined
    const onKey = e => {
      if (e.key !== 'Escape') return
      if (auth) closeAuth()
      else if (settingsOpen) closeSettings()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [auth, settingsOpen, closeAuth, closeSettings])

  const next = auth && auth.next
  return (
    <>
      {auth && (
        <AuthModal
          key={auth.mode}
          message={auth.message}
          initialMode={auth.mode}
          onClose={closeAuth}
          onSuccess={next ? () => { if (next !== pathname) navigate(next) } : undefined}
        />
      )}
      <Suspense fallback={null}>
        {settingsOpen && <SettingsSheet />}
      </Suspense>
    </>
  )
}
