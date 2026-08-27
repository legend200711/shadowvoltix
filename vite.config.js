import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      base: '/',
      includeAssets: ['icons/*.png', 'icons/*.svg', '*.svg'],
      manifest: {
        id: '/',
        name: 'ShadowVoltix Audio',
        short_name: 'ShadowVoltix',
        description: 'Upload sounds. Drop beats. Find something new.',
        theme_color: '#0a0a0f',
        background_color: '#0a0a0f',
        // display_override: browser checks these in order.
        // 'window-controls-overlay' = best desktop PWA chrome
        // 'standalone'              = no browser UI (Android/desktop install)
        // 'minimal-ui'              = fallback with minimal controls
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
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Ensure the SW claims all clients immediately on update
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'firebase-storage-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 7 * 24 * 60 * 60 }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-stylesheets' }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: { maxEntries: 10, maxAgeSeconds: 365 * 24 * 60 * 60 }
            }
          }
        ]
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
