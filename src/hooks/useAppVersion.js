/**
 * useAppVersion — ShadowVoltix Global Hard Update Hook
 *
 * Responsibilities:
 *  1. Subscribe to Firestore `appConfig/versionControl` in real-time.
 *  2. Compare `requiredVersion` against the build-stamped __SHADOWVOLTIX_VERSION__.
 *  3. When a newer version is required, drive the full update cycle:
 *       a. Tell the waiting SW to skip-waiting (activates the new SW).
 *       b. The new SW will broadcast SW_UPDATED → we reload once.
 *       c. If no SW is present, fall back to a direct hard reload.
 *  4. Guard against reload loops (track last-reloaded version in sessionStorage).
 *  5. Guard against offline: never reload when navigator.onLine is false.
 *  6. Periodic check (every 5 min) while the tab is open.
 */

import { useEffect, useRef } from 'react'
import { doc, onSnapshot, getDoc } from 'firebase/firestore'
import { db } from '../firebase/config'

// The version string baked in at build time by vite.config.js define.
// Falls back to 'dev' in dev mode where the global isn't defined.
const CURRENT_VERSION =
  typeof __SHADOWVOLTIX_VERSION__ !== 'undefined'
    ? __SHADOWVOLTIX_VERSION__
    : 'dev'

const VERSION_DOC = doc(db, 'appConfig', 'versionControl')

// sessionStorage key — cleared on tab close, so each fresh session gets a clean slate.
const SESSION_KEY = 'sv_last_reload_version'

export function useAppVersion() {
  const reloadingRef = useRef(false)

  useEffect(() => {
    // Don't run in dev (version is always 'dev')
    if (CURRENT_VERSION === 'dev') return

    let unsubscribe = null
    let periodicTimer = null

    // ── Core update logic ────────────────────────────────────────────────────
    async function handleVersionDoc(data) {
      if (!data) return

      const required = data.requiredVersion
      if (!required || required === CURRENT_VERSION) return   // up to date

      // Offline guard — don't reload, wait for connectivity
      if (!navigator.onLine) {
        console.log('[AppVersion] Update needed but offline — deferring')
        return
      }

      // Loop guard — if we already reloaded for this exact required version
      // in this session, don't reload again.
      const lastReloaded = sessionStorage.getItem(SESSION_KEY)
      if (lastReloaded === required) {
        console.warn('[AppVersion] Already reloaded for version', required, '— skipping to avoid loop')
        return
      }

      if (reloadingRef.current) return
      reloadingRef.current = true

      console.log(`[AppVersion] Update detected: ${CURRENT_VERSION} → ${required}`)
      sessionStorage.setItem(SESSION_KEY, required)

      // ── Step 1: prefer the vite-plugin-pwa updateSW() function ────────────
      // main.jsx exposes window.__svUpdateSW which calls skipWaiting + reloads.
      if (typeof window.__svUpdateSW === 'function') {
        console.log('[AppVersion] Triggering update via vite-plugin-pwa updateSW()')
        await window.__svUpdateSW(true)
        return
      }

      // ── Step 2: fall back to raw SW registration control ──────────────────
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration()
        if (reg) {
          // Force the SW to check for an update (fetches the SW script)
          try { await reg.update() } catch {}

          if (reg.waiting) {
            // There is already a new SW waiting — tell it to activate now
            reg.waiting.postMessage({ type: 'SKIP_WAITING' })
            // SW will broadcast SW_UPDATED → listener below reloads
            return
          }

          if (reg.installing) {
            // SW is still installing — wait for it to move to waiting
            await new Promise(resolve => {
              reg.installing.addEventListener('statechange', function handler(e) {
                if (e.target.state === 'installed') {
                  e.target.postMessage({ type: 'SKIP_WAITING' })
                  resolve()
                } else if (e.target.state === 'activated') {
                  resolve()
                }
              })
            })
            return // SW_UPDATED message will trigger the reload
          }
        }
      }

      // ── Fallback: no SW available, reload directly ─────────────────────────
      console.log('[AppVersion] No waiting SW — hard reloading directly')
      setTimeout(() => window.location.reload(), 300)
    }

    // ── SW_UPDATED message from the activated service worker ─────────────────
    function onSWMessage(event) {
      if (event.data?.type === 'SW_UPDATED') {
        console.log('[AppVersion] SW_UPDATED received — reloading page')
        // Small delay so any in-flight analytics/writes can flush
        setTimeout(() => window.location.reload(), 300)
      }
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSWMessage)
    }

    // ── Online guard: when we come back online, check version immediately ─────
    function onOnline() {
      getDoc(VERSION_DOC).then(snap => {
        if (snap.exists()) handleVersionDoc(snap.data())
      }).catch(() => {})
    }
    window.addEventListener('online', onOnline)

    // ── Real-time Firestore subscription ─────────────────────────────────────
    unsubscribe = onSnapshot(
      VERSION_DOC,
      snap => { if (snap.exists()) handleVersionDoc(snap.data()) },
      err => console.warn('[AppVersion] Firestore snapshot error:', err)
    )

    // ── Periodic poll fallback (every 5 min) — catches cases where Firestore
    //    WebSocket is blocked but HTTP works ──────────────────────────────────
    periodicTimer = setInterval(() => {
      if (!navigator.onLine) return
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistration()
          .then(reg => reg?.update())
          .catch(() => {})
      }
      getDoc(VERSION_DOC).then(snap => {
        if (snap.exists()) handleVersionDoc(snap.data())
      }).catch(() => {})
    }, 5 * 60 * 1000)

    return () => {
      if (unsubscribe) unsubscribe()
      clearInterval(periodicTimer)
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSWMessage)
      }
      window.removeEventListener('online', onOnline)
    }
  }, [])
}
