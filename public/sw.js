/**
 * ShadowVoltix Service Worker
 *
 * Strategy: injectManifest (Workbox injects the precache manifest here).
 * - Precaches all hashed build assets (JS, CSS, HTML, images, offline.html).
 * - Runtime caches ARTWORK ONLY (Firebase Storage + R2 images), small + capped.
 * - NEVER caches audio: songs stream straight from the network (Range
 *   requests/seeking keep working, and phones don't fill up with music).
 * - Runtime caches Google Fonts.
 * - Responds to SKIP_WAITING messages from the app update system.
 * - Broadcasts SW_UPDATED to all clients so they can reload safely.
 * - Cleans up ALL old caches on activate — no stale assets left behind.
 * - Serves offline.html for navigation requests when the network is unavailable.
 */

import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'
import { registerRoute, NavigationRoute, setCatchHandler } from 'workbox-routing'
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
// v8: the v7 Firebase Storage cache could contain full audio files — bumping
// the prefix makes activate delete it. v7 itself replaced the '/music/' caches.
const CURRENT_CACHE_PREFIX = 'sv-runtime-v8'
const ARTWORK_CACHE = `${CURRENT_CACHE_PREFIX}-artwork`
const FONTS_CACHE = `${CURRENT_CACHE_PREFIX}-fonts`

// Workbox's internal precache cache is named "workbox-precache-v2-<scope>"
// (scope includes the full origin + path). We preserve any cache whose name
// starts with "workbox-precache-v2" so Workbox can manage its own cleanup.
const WORKBOX_PRECACHE_PREFIX = 'workbox-precache-v2'

// ── Navigation fallback ───────────────────────────────────────────────────────
// The app uses HashRouter so all real navigation is to /shadowvoltix/#/... — index.html
// is always the right shell to serve.
// SW scope is /shadowvoltix/ so it only controls requests under that path.
registerRoute(
  new NavigationRoute(
    createHandlerBoundToURL('/shadowvoltix/index.html'),
    {
      // Don't intercept the SW script or manifest itself
      denylist: [/\/sw\.js$/, /\/manifest\.webmanifest$/],
    }
  )
)

// ── Runtime: artwork only (Firebase Storage + Cloudflare R2 public bucket) ────
// Only requests the browser makes for <img> elements are cached. Audio
// (destination 'audio', Range requests) is deliberately NOT matched, so the
// browser streams it natively without the service worker in the way.
// This only changes this app's own SW — Cloudflare caching is untouched.
const isArtworkHost = (url) =>
  url.hostname === 'firebasestorage.googleapis.com' || url.hostname.endsWith('.r2.dev')

registerRoute(
  ({ url, request }) => isArtworkHost(url) && request.destination === 'image',
  new CacheFirst({
    cacheName: ARTWORK_CACHE,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 60,
        maxAgeSeconds: 14 * 24 * 60 * 60,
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

// ── Offline fallback ──────────────────────────────────────────────────────────
// The app shell (index.html) is precached and served by the NavigationRoute
// above, so the app opens offline. If any navigation still fails (e.g. the
// precache was evicted), serve the branded offline.html. (Previously a second
// raw 'fetch' listener tried to respond to requests Workbox had already
// answered, which threw errors in the SW.)
setCatchHandler(async ({ request }) => {
  if (request.mode === 'navigate') {
    const offlinePage = await caches.match('/shadowvoltix/offline.html', { ignoreSearch: true })
    return offlinePage || new Response(
      '<h1>Offline</h1><p>No connection.</p>',
      { headers: { 'Content-Type': 'text/html' } }
    )
  }
  return Response.error()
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
