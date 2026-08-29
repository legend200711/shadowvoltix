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

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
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
      registerType: 'prompt',
      base: '/',
      includeAssets: ['icons/*.png', 'icons/*.svg', '*.svg'],
      manifest: {
        id: '/',
        name: 'ShadowVoltix Audio',
        short_name: 'ShadowVoltix',
        description: 'Upload sounds. Drop beats. Find something new.',
        theme_color: '#0a0a0f',
        background_color: '#0a0a0f',
        display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
        display: 'standalone',
        orientation: 'any',
        start_url: '/?utm_source=pwa',
        scope: '/',
        lang: 'en',
        dir: 'ltr',
        categories: ['music', 'entertainment', 'social'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: '/icons/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          }
        ]
      },
      injectManifest: {
        // Precache all hashed build output.
        // icons/ and root SVGs are already listed in includeAssets above,
        // so we narrow globPatterns to assets in the dist root and assets/.
        // Workbox deduplicates by URL, but being explicit avoids the
        // "precaching without revision" console warning for static assets.
        globPatterns: ['**/*.{js,css,html,woff2}', 'icons/*.png', '*.svg'],
        // Strip the utm_source param Workbox adds to start_url so precache
        // lookups work for both /?utm_source=pwa and / navigation requests.
        dontCacheBustURLsMatching: /\.\w{8}\./,
      }
    })
  ],
  server: { port: 5173 },
  build: {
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
