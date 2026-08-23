import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/dj/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      base: '/dj/',
      includeAssets: ['icons/*.png', '*.svg'],
      manifest: {
        name: 'Shadow Nexus Social DJ System',
        short_name: 'Shadow Nexus DJ',
        description: 'Music. Sounds. Chaos. Creativity.',
        theme_color: '#0a0a0f',
        background_color: '#0a0a0f',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/dj/',
        scope: '/dj/',
        icons: [
          { src: '/dj/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/dj/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/dj/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          { src: '/dj/icons/favicon.svg', sizes: 'any', type: 'image/svg+xml' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'firebase-storage-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 7 * 24 * 60 * 60 }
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
