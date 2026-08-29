/**
 * ShadowVoltix Service Worker
 *
 * Strategy: injectManifest (Workbox injects the precache manifest here).
 * - Precaches all hashed build assets (JS, CSS, HTML, images).
 * - Runtime caches Firebase Storage audio/cover URLs.
 * - Responds to SKIP_WAITING messages from the app update system.
 * - Broadcasts SW_UPDATED to all clients so they can reload safely.
 * - Cleans up ALL old caches on activate — no stale assets left behind.
 */

import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'
import { registerRoute } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

// ── Precache ──────────────────────────────────────────────────────────────────
// Workbox replaces self.__WB_MANIFEST at build time with the hashed asset list.
precacheAndRoute(self.__WB_MANIFEST)

// Remove entries from the precache that are no longer in the manifest
cleanupOutdatedCaches()

// ── Claim clients ─────────────────────────────────────────────────────────────
// After activation the new SW immediately controls all open tabs rather than
// waiting for the user to close and reopen every tab.
clientsClaim()

// ── Cache name for this SW version ────────────────────────────────────────────
// Every new SW gets a fresh cache name keyed to its precache revision.
// Old cache names (different prefix) are deleted during activate.
const CURRENT_CACHE_PREFIX = 'sv-runtime-v4'
const FIREBASE_STORAGE_CACHE = `${CURRENT_CACHE_PREFIX}-firebase-storage`
const FONTS_CACHE = `${CURRENT_CACHE_PREFIX}-fonts`

// Workbox's internal precache cache is named "workbox-precache-v2-<scope>"
// (scope includes the full origin + path). We preserve any cache whose name
// starts with "workbox-precache-v2" so Workbox can manage its own cleanup.
const WORKBOX_PRECACHE_PREFIX = 'workbox-precache-v2'

// ── Runtime: Firebase Storage audio / cover art ───────────────────────────────
registerRoute(
  ({ url }) => url.hostname === 'firebasestorage.googleapis.com',
  new CacheFirst({
    cacheName: FIREBASE_STORAGE_CACHE,
    plugins: [
      new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 7 * 24 * 60 * 60 })
    ],
  })
)

// ── Runtime: Google Fonts ─────────────────────────────────────────────────────
registerRoute(
  ({ url }) => url.hostname === 'fonts.googleapis.com',
  new StaleWhileRevalidate({ cacheName: `${FONTS_CACHE}-sheets` })
)
registerRoute(
  ({ url }) => url.hostname === 'fonts.gstatic.com',
  new CacheFirst({
    cacheName: `${FONTS_CACHE}-files`,
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 365 * 24 * 60 * 60 })
    ],
  })
)

// ── Install ───────────────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  // Do NOT call skipWaiting() here — the app controls when to activate
  // via a SKIP_WAITING message.  This prevents a half-loaded page from
  // suddenly being controlled by a new SW mid-session.
  console.log('[SW] Installed — waiting for app signal to activate')
})

// ── Activate: purge every cache that doesn't belong to this SW ────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const allCacheNames = await caches.keys()
      await Promise.all(
        allCacheNames
          .filter(name =>
            // Keep: caches belonging to this SW version
            !name.startsWith(CURRENT_CACHE_PREFIX) &&
            // Keep: Workbox's own precache store (named "workbox-precache-v2-<scope>")
            !name.startsWith(WORKBOX_PRECACHE_PREFIX)
          )
          .map(name => {
            console.log('[SW] Deleting stale cache:', name)
            return caches.delete(name)
          })
      )
      // Notify every open ShadowVoltix tab that the new SW is now active
      const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
      clients.forEach(client => client.postMessage({ type: 'SW_UPDATED' }))
      console.log('[SW] Activated — all stale caches cleared')
    })()
  )
})

// ── Message handler ───────────────────────────────────────────────────────────
// The app's useAppVersion hook sends SKIP_WAITING when it detects a new version.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    console.log('[SW] Received SKIP_WAITING — activating now')
    self.skipWaiting()
  }
})
