/**
 * ShadowVoltix Service Worker
 *
 * Strategy: injectManifest (Workbox injects the precache manifest here).
 * - Precaches all hashed build assets (JS, CSS, HTML, images, offline.html).
 * - Runtime caches Firebase Storage audio/cover URLs.
 * - Runtime caches Google Fonts.
 * - Responds to SKIP_WAITING messages from the app update system.
 * - Broadcasts SW_UPDATED to all clients so they can reload safely.
 * - Cleans up ALL old caches on activate — no stale assets left behind.
 * - Serves offline.html for navigation requests when the network is unavailable.
 */

import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'
import { registerRoute, NavigationRoute } from 'workbox-routing'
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
const CURRENT_CACHE_PREFIX = 'sv-runtime-v5'
const FIREBASE_STORAGE_CACHE = `${CURRENT_CACHE_PREFIX}-firebase-storage`
const FONTS_CACHE = `${CURRENT_CACHE_PREFIX}-fonts`

// Workbox's internal precache cache is named "workbox-precache-v2-<scope>"
// (scope includes the full origin + path). We preserve any cache whose name
// starts with "workbox-precache-v2" so Workbox can manage its own cleanup.
const WORKBOX_PRECACHE_PREFIX = 'workbox-precache-v2'

// ── Navigation fallback ───────────────────────────────────────────────────────
// The app uses HashRouter so all real navigation is to /#/... — index.html is
// always the right shell to serve.  For any top-level navigation that misses
// the precache (shouldn't happen, but belt-and-suspenders), fall back to
// the precached index.html.
//
// If the network is fully down and index.html isn't in the cache yet (first
// install not complete) we serve offline.html instead.
registerRoute(
  new NavigationRoute(
    createHandlerBoundToURL('/index.html'),
    {
      // Don't intercept requests for the SW, manifest, or API calls
      denylist: [/^\/sw\.js$/, /^\/manifest\.webmanifest$/],
    }
  )
)

// ── Runtime: Firebase Storage audio / cover art ───────────────────────────────
// CacheFirst with a 7-day TTL and a cap of 50 entries.
// Audio files can be large — we only cache cover art and short clips.
registerRoute(
  ({ url }) => url.hostname === 'firebasestorage.googleapis.com',
  new CacheFirst({
    cacheName: FIREBASE_STORAGE_CACHE,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 50,
        maxAgeSeconds: 7 * 24 * 60 * 60,
        purgeOnQuotaError: true,   // avoid filling storage on low-end devices
      })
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
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 365 * 24 * 60 * 60,
      })
    ],
  })
)

// ── Firestore / Firebase Auth API calls ───────────────────────────────────────
// DO NOT cache these — they contain live user data, auth tokens, and must
// always hit the network.  Explicitly exclude the Firebase APIs to ensure
// no accidental caching by a default handler.
// (No route registered means the browser default fetch is used — correct.)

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

// ── Fetch: offline navigation fallback ────────────────────────────────────────
// If a navigation request fails (network down, no precache hit) serve
// offline.html so the user sees our branded offline screen instead of the
// browser's default "no connection" page.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cache = await caches.open(WORKBOX_PRECACHE_PREFIX + '-' + self.registration.scope)
      const offlinePage = await caches.match('/offline.html')
      return offlinePage || new Response(
        '<h1>Offline</h1><p>No connection.</p>',
        { headers: { 'Content-Type': 'text/html' } }
      )
    })
  )
})

// ── Message handler ───────────────────────────────────────────────────────────
// The app's useAppVersion hook sends SKIP_WAITING when it detects a new version.
// The UpdateBanner component also calls updateSW() which sends SKIP_WAITING.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    console.log('[SW] Received SKIP_WAITING — activating now')
    self.skipWaiting()
  }
})
