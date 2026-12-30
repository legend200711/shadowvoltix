import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'child_process'

// Build-time version: git-short-hash + unix timestamp → always unique per deploy
function buildVersion() {
  try {
    const hash = execSync('git rev-parse --short HEAD', { stdio: ['pipe','pipe','pipe'] })
      .toString().trim()
    return `${hash}-${Date.now()}`
  } catch {
    return `build-${Date.now()}`
  }
}

const SHADOWVOLTIX_VERSION = process.env.SHADOWVOLTIX_VERSION || buildVersion()

// GitHub Pages deploys to https://legend200711.github.io/shadowvoltix/
// VITE_BASE_PATH overrides for other hosts (Firebase Hosting uses '/')
const BASE = process.env.VITE_BASE_PATH || '/shadowvoltix/'

export default defineConfig({
  base: BASE,
  define: {
    // Injected at compile time — clients read this to know their deployed version.
    // Referenced in the app as __SHADOWVOLTIX_VERSION__ (replaced at build time).
    __SHADOWVOLTIX_VERSION__: JSON.stringify(SHADOWVOLTIX_VERSION),
  },
  plugins: [
    react(),
    VitePWA({
      // injectManifest lets us write a custom SW (public/sw.js) while Workbox
      // still injects the precache manifest.  Full skipWaiting / message control.
      strategies: 'injectManifest',
      srcDir: 'public',
      filename: 'sw.js',

      // registerType: 'prompt' — the app controls when to activate the new SW.
      // The UpdateBanner component listens for the sw:update-available event and
      // calls updateSW() only when the user confirms, preventing a mid-session reload.
      registerType: 'prompt',

      // Inject the virtual:pwa-register module into the build so main.jsx can
      // import registerSW from it.
      injectRegister: 'script-defer',

      base: BASE,

      // Static assets that should be added to the precache manifest
      includeAssets: [
        'icons/*.png',
        'icons/*.svg',
        '*.svg',
        'favicon.svg',
        'offline.html',
      ],

      // ── Web App Manifest ────────────────────────────────────────────────────
      manifest: {
        id: `${BASE}`,
        name: 'ShadowVoltix Audio',
        short_name: 'ShadowVoltix',
        description: 'Stream music, albums and DJ mixes from independent artists — free to listen, no account needed. Creators can upload whole albums.',
        theme_color: '#0a0a0f',
        background_color: '#0a0a0f',
        // Window Controls Overlay gives a native desktop title-bar feel.
        // Falls back through standalone → minimal-ui for older/unsupported browsers.
        display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
        display: 'standalone',
        orientation: 'any',
        // start_url and scope must be relative to the sub-path on GitHub Pages
        start_url: `${BASE}?utm_source=pwa`,
        scope: BASE,
        lang: 'en',
        dir: 'ltr',
        categories: ['music', 'entertainment', 'social'],
        // App shortcuts — appear on long-press of the home screen / taskbar icon
        shortcuts: [
          {
            name: 'Discover',
            short_name: 'Discover',
            description: 'Browse all sounds',
            url: `${BASE}#/discover?utm_source=pwa_shortcut`,
            icons: [{ src: `${BASE}icons/icon-192.png`, sizes: '192x192' }]
          },
          {
            name: 'Upload Studio',
            short_name: 'Upload',
            description: 'Upload songs or a whole album',
            url: `${BASE}?utm_source=pwa_shortcut&action=upload`,
            icons: [{ src: `${BASE}icons/icon-192.png`, sizes: '192x192' }]
          },
          {
            name: 'Your Library',
            short_name: 'Library',
            description: 'Playlists, queue and recently played',
            url: `${BASE}#/library?utm_source=pwa_shortcut`,
            icons: [{ src: `${BASE}icons/icon-192.png`, sizes: '192x192' }]
          },
        ],
        icons: [
          {
            src: `${BASE}icons/icon-192.png`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: `${BASE}icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            // Maskable icon — fills the adaptive icon shape on Android
            src: `${BASE}icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            // SVG icon — scales perfectly on any resolution
            src: `${BASE}icons/favicon.svg`,
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          }
        ]
      },

      // ── injectManifest options ──────────────────────────────────────────────
      injectManifest: {
        // Precache all hashed build output files.
        globPatterns: [
          '**/*.{js,css,html,woff2}',
          'icons/*.png',
          '*.svg',
          'offline.html',
        ],
        // Strip the utm_source param so precache lookups work for both
        // /music/?utm_source=pwa and plain /music/ navigation requests.
        dontCacheBustURLsMatching: /\.\w{8}\./,
        // Owner-only / creator-only screens are fetched on demand instead of
        // being downloaded by every visitor's service worker.
        globIgnores: ['**/AdminPage-*.js', '**/StudioPage-*.js', '**/engine-*.js', '**/AlbumEditModal-*.js'],
      },

      // ── Dev options ─────────────────────────────────────────────────────────
      // Enable SW in dev mode so PWA features can be tested with `vite dev`.
      // Uses the same injectManifest strategy as production.
      devOptions: {
        enabled: false,   // set to true locally when debugging SW; keep false by default
        type: 'module',
        navigateFallback: 'index.html',
      },
    })
  ],
  server: { port: 5173 },
  build: {
    // Older-device support: emit syntax that iOS/Safari 12+, Chrome 64+,
    // Firefox 67+ and Edge 79+ can parse (Vite's default needs Safari 14+).
    // Missing runtime APIs are shimmed by the small inline script in index.html.
    target: ['es2017', 'chrome64', 'edge79', 'firefox67', 'safari12'],
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/firebase')) return 'firebase'
          if (id.includes('node_modules/react') || id.includes('node_modules/react-router-dom')) return 'react-vendor'
          if (id.includes('node_modules/lucide') || id.includes('node_modules/date-fns') || id.includes('node_modules/uuid')) return 'ui'
        }
      }
    }
  }
})
