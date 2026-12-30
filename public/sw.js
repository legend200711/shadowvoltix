/**
 * ShadowVoltix Service Worker
 *
 * Strategy: injectManifest (Workbox injects the precache manifest here).
 * - Precaches the app shell: hashed JS/CSS, index.html, icons, offline.html.
 *   Creator/owner-only screens are excluded in vite.config.js and are fetched
 *   on demand instead.
 * - Navigations get the precached app shell (works offline); if even that is
 *   missing, the network, then the branded offline.html page.
 * - Audio is NEVER cached or intercepted: no route matches audio, R2 or
 *   Firebase Storage URLs, so the browser streams songs itself with native
 *   Range-request (seeking) support and nothing large is stored on the device.
 * - Google Fonts are cached (small, versioned files) — skipped entirely in
 *   Low-Data Mode because the page never requests them.
 * - Responds to SKIP_WAITING messages from the app update system.
 * - Broadcasts SW_UPDATED to all clients so they can reload safely.
 * - Cleans up ALL old caches on activate — no stale assets left behind.
 *
 * Written in ES2017 syntax so older Safari/Chrome versions can parse it.
 */

import { precacheAndRoute, cleanupOutdatedCaches, matchPrecache } from 'workbox-precaching'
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

// ── Cache names for this SW version ───────────────────────────────────────────
// v8: audio is no longer routed through the service worker. Bumping the prefix
// deletes the v7 runtime caches (including the old Firebase Storage cache) on
// first activate, freeing that space on users' devices.
// v9: the radio-only site no longer caches artwork, so the v8 artwork cache
// left by the previous version is deleted the same way.
const CURRENT_CACHE_PREFIX = 'sv-runtime-v9'
const FONTS_CACHE = `${CURRENT_CACHE_PREFIX}-fonts`

// Workbox's internal precache cache is named "workbox-precache-v2-<scope>".
// It is preserved so Workbox can manage its own cleanup.
const WORKBOX_PRECACHE_PREFIX = 'workbox-precache-v2'

// The deployment base comes from the registration scope, so the same file works
// on GitHub Pages ('/shadowvoltix/') and at a domain root ('/').
const BASE_PATH = new URL(self.registration.scope).pathname
const INDEX_URL = BASE_PATH + 'index.html'
const OFFLINE_URL = BASE_PATH + 'offline.html'

function minimalOfflineResponse() {
  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Offline — ShadowVoltix</title></head>' +
    '<body style="margin:0;padding:3rem 1rem;background:#0a0a0f;color:#e8e8f0;font-family:sans-serif;text-align:center">' +
    '<h1 style="color:#00aaff">You are offline</h1><p>Reconnect to keep listening.</p>' +
    '<p><a href="' + BASE_PATH + '" style="color:#00ff88">Try again</a></p></body></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
}

// ── Navigation: app shell → network → offline page ────────────────────────────
// The app uses HashRouter, so every real navigation is to the base URL (with an
// optional query such as ?action=upload) and index.html is always the shell.
async function handleNavigation({ request }) {
  try {
    const shell = await matchPrecache(INDEX_URL)
    if (shell) return shell
  } catch (err) {
    // fall through to the network
  }
  try {
    return await fetch(request)
  } catch (err) {
    let offline = null
    try { offline = await matchPrecache(OFFLINE_URL) } catch (e) { offline = null }
    return offline || minimalOfflineResponse()
  }
}

registerRoute(
  new NavigationRoute(handleNavigation, {
    // Never answer for the SW script, the manifest, the standalone pages or
    // Firebase Hosting's reserved /__/ URLs.
    denylist: [
      /\/sw\.js$/,
      /\/manifest\.webmanifest$/,
      /\/offline\.html$/,
      /\/404\.html$/,
      /\/__\//,
    ],
  })
)

// ── Runtime: Google Fonts ─────────────────────────────────────────────────────
registerRoute(
  ({ url }) => url.hostname === 'fonts.googleapis.com',
  new StaleWhileRevalidate({
    cacheName: `${FONTS_CACHE}-sheets`,
    plugins: [new ExpirationPlugin({ maxEntries: 4, purgeOnQuotaError: true })],
  })
)
registerRoute(
  ({ url }) => url.hostname === 'fonts.gstatic.com',
  new CacheFirst({
    cacheName: `${FONTS_CACHE}-files`,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 12,
        maxAgeSeconds: 365 * 24 * 60 * 60,
        purgeOnQuotaError: true,
      }),
    ],
  })
)

// ── Not cached, on purpose ────────────────────────────────────────────────────
// • Audio and artwork from R2 / Firebase Storage: streamed by the browser
//   (images use the normal HTTP cache; cross-origin <img> responses are opaque
//   and would cost several MB of quota each if stored here).
// • Firestore / Firebase Auth / upload Worker calls: live data and tokens.
// No route is registered for them, so the browser's own fetch is used.

// ── Install ───────────────────────────────────────────────────────────────────
self.addEventListener('install', () => {
  // Do NOT call skipWaiting() here — the app controls when to activate
  // via a SKIP_WAITING message. This prevents a half-loaded page from
  // suddenly being controlled by a new SW mid-session.
})

// ── Activate: purge every cache that doesn't belong to this SW ────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const allCacheNames = await caches.keys()
      await Promise.all(
        allCacheNames
          .filter(name =>
            !name.startsWith(CURRENT_CACHE_PREFIX) &&
            !name.startsWith(WORKBOX_PRECACHE_PREFIX)
          )
          .map(name => caches.delete(name))
      )
      // Notify every open ShadowVoltix tab that the new SW is now active
      const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
      clients.forEach(client => client.postMessage({ type: 'SW_UPDATED' }))
    })()
  )
})

// ── Message handler ───────────────────────────────────────────────────────────
// The app's update banner sends SKIP_WAITING when the user accepts an update.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})
