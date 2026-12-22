import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Use public/manifest.json as the single source of truth for PWA & TWA
      manifest: false,
      includeAssets: ['icon-192.png', 'icon-512.png', 'logo.png', 'manifest.json'],
      workbox: {
        navigateFallbackDenylist: [/^\/\.well-known\//],
      },
    }),
  ],
})
