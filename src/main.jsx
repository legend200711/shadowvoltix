import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App.jsx'

// Tells the boot watchdog in index.html that the app bundle loaded and parsed.
window.__svBooted = true

// ── Service Worker Registration (Workbox Window) ─────────────────────────────
// registerSW is injected by vite-plugin-pwa.
// updateSW holds a function we can call to activate a waiting SW + reload.
// The actual UI for prompting the user lives in App → UpdateBanner.
//
// onNeedRefresh  → a new SW has installed and is waiting; we broadcast this
//                  via a custom event so the update banner can show.
// onOfflineReady → SW has precached the app shell; ready for offline use.
//
if ('serviceWorker' in navigator) {
  const updateSW = registerSW({
    onNeedRefresh() {
      // Dispatch a custom event so any component can listen without prop-drilling
      window.dispatchEvent(new CustomEvent('sw:update-available', { detail: { updateSW } }))
    },
    onOfflineReady() {
      console.info('[SW] App is ready to work offline.')
      window.dispatchEvent(new CustomEvent('sw:offline-ready'))
    },
    onRegistered(reg) {
      if (reg) {
        console.info('[SW] Service worker registered.')
        // Poll for updates every 60 minutes while the tab is open
        setInterval(() => {
          reg.update().catch(() => {})
        }, 60 * 60 * 1000)
      }
    },
    onRegisterError(err) {
      console.warn('[SW] Service worker registration failed:', err)
    },
    // immediate: false → SW waits for our SKIP_WAITING signal (controlled via
    // useAppVersion + the update banner), preventing mid-session disruption.
    immediate: false,
  })

  // Also expose it globally so useAppVersion can call it if needed
  window.__svUpdateSW = updateSW
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
