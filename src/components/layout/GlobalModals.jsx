import { useState, useEffect } from 'react'
import { OPEN_UPLOAD_EVENT, OPEN_AUTH_EVENT } from './navItems'
import { useAuth } from '../../contexts/AuthContext'
import UploadModal from '../audio/UploadModal'
import AuthModal from '../auth/AuthModal'

/**
 * Hosts the Upload Studio and sign-in modals for the whole app.
 * The desktop rail and the mobile menu open them through window events.
 */
export default function GlobalModals() {
  const { user } = useAuth()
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
  useEffect(() => {
    const up = () => { if (user) setShowUpload(true); else setShowAuth(true) }
    const au = () => setShowAuth(true)
    window.addEventListener(OPEN_UPLOAD_EVENT, up)
    window.addEventListener(OPEN_AUTH_EVENT, au)
    return () => { window.removeEventListener(OPEN_UPLOAD_EVENT, up); window.removeEventListener(OPEN_AUTH_EVENT, au) }
  }, [user])

  return (
    <>
      {showUpload && <UploadModal onClose={() => setShowUpload(false)} />}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </>
  )
}
