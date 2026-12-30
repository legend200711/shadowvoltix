/**
 * UpdateBanner — non-intrusive PWA update notification
 *
 * Listens for the custom 'sw:update-available' event dispatched from main.jsx
 * when vite-plugin-pwa's registerSW detects a new service worker waiting.
 *
 * Shows a slim bottom banner (above the on-air strip) with a "Reload" action.
 * The user is never force-reloaded mid-session.
 *
 * Also listens for 'sw:offline-ready' to briefly confirm the app is cached.
 */

import { useState, useEffect } from 'react'
import { RefreshCw, WifiOff, X } from 'lucide-react'

export default function UpdateBanner() {
  const [update, setUpdate]         = useState(null)   // { updateSW: fn } | null
  const [offlineReady, setOffline]  = useState(false)

  useEffect(() => {
    function onUpdateAvailable(e) {
      setUpdate({ updateSW: e.detail?.updateSW })
    }
    function onOfflineReady() {
      setOffline(true)
      // Auto-dismiss the offline-ready notice after 4 s
      setTimeout(() => setOffline(false), 4000)
    }

    window.addEventListener('sw:update-available', onUpdateAvailable)
    window.addEventListener('sw:offline-ready',    onOfflineReady)
    return () => {
      window.removeEventListener('sw:update-available', onUpdateAvailable)
      window.removeEventListener('sw:offline-ready',    onOfflineReady)
    }
  }, [])

  async function handleUpdate() {
    if (update?.updateSW) {
      await update.updateSW(true)  // true → skip waiting + reload
    } else {
      window.location.reload()
    }
    setUpdate(null)
  }

  // ── Update available banner ────────────────────────────────────────────────
  if (update) {
    return (
      <div
        role="alert"
        aria-live="polite"
        style={{
          position: 'fixed',
          // Sit above the on-air strip (its height includes the safe area)
          bottom: 'calc(var(--nav-height) + var(--player-height) + var(--onair-height, env(safe-area-inset-bottom, 0px)) + 0.5rem)',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 600,
          background: 'var(--bg-surface)',
          border: '1px solid var(--neon-blue-dim)',
          borderRadius: 'var(--radius-md)',
          padding: '0.6rem 0.9rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          boxShadow: '0 4px 24px rgba(0,100,255,0.25)',
          backdropFilter: 'blur(12px)',
          maxWidth: 'calc(100vw - 2rem)',
          width: 'max-content',
          animation: 'toastIn 0.3s ease',
        }}
      >
        <RefreshCw size={14} color="var(--neon-blue)" />
        <span style={{ fontSize: '0.78rem', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
          New version available
        </span>
        <button
          onClick={handleUpdate}
          style={{
            padding: '0.25rem 0.65rem',
            borderRadius: 6,
            background: 'var(--neon-blue)',
            color: '#000',
            fontSize: '0.72rem',
            fontWeight: 700,
            fontFamily: 'var(--font-ui)',
            letterSpacing: '0.04em',
            border: 'none',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          Reload
        </button>
        <button
          onClick={() => setUpdate(null)}
          aria-label="Dismiss"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '0.2rem',
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
          }}
        >
          <X size={12} />
        </button>
      </div>
    )
  }

  // ── Offline-ready toast ────────────────────────────────────────────────────
  if (offlineReady) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          position: 'fixed',
          bottom: 'calc(var(--nav-height) + var(--player-height) + var(--onair-height, env(safe-area-inset-bottom, 0px)) + 0.5rem)',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 600,
          background: 'var(--bg-surface)',
          border: '1px solid var(--success)',
          borderRadius: 'var(--radius-md)',
          padding: '0.6rem 0.9rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          boxShadow: '0 4px 24px rgba(0,255,136,0.15)',
          backdropFilter: 'blur(12px)',
          maxWidth: 'calc(100vw - 2rem)',
          width: 'max-content',
          animation: 'toastIn 0.3s ease',
        }}
      >
        <WifiOff size={14} color="var(--success)" />
        <span style={{ fontSize: '0.78rem', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
          App ready for offline use
        </span>
      </div>
    )
  }

  return null
}
