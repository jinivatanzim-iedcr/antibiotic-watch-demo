import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

// '?b64' imports a binary file as a base64 string inside the JavaScript (used for the demo database image,
// so the demo needs no separate data file; some hosts serve such files only as downloads).
const base64Import = () => ({
  name: 'base64-import',
  load(id) { if (id.endsWith('?b64')) return `export default ${JSON.stringify(readFileSync(id.slice(0, -4)).toString('base64'))}` }
})

// Demo builds carry their own name, and leave a marker file that the Android build reads
// (it then installs as a separate app, "Antibiotic Watch (Demo)", next to the real one).
const DEMO_NAME = 'Antibiotic Watch (Demo)'
const demoMarker = (mode) => ({
  name: 'demo-name-and-marker',
  transformIndexHtml(html) { return mode === 'demo' ? html.replace('<title>Antibiotic Watch</title>', `<title>${DEMO_NAME}</title>`) : html },
  generateBundle() { if (mode === 'demo') this.emitFile({ type: 'asset', fileName: 'demo-mode.txt', source: 'demo\n' }) }
})

// Live build: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.production.
// Demo build (vite build --mode demo): no server; the database runs in the browser with invented data.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    base64Import(),
    demoMarker(mode),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: mode === 'demo' ? DEMO_NAME : 'Antibiotic Watch',
        short_name: mode === 'demo' ? 'AW Demo' : 'Antibiotic Watch',
        description: 'Weekly antibiotic count for IMCI corners',
        theme_color: '#14532d',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        skipWaiting: true,      // a new version takes over at once, so nobody keeps seeing an old copy
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: mode === 'demo' ? ['**/*.{js,css,html,png,svg,wasm}'] : ['**/*.{js,css,html,png,svg}'],
        maximumFileSizeToCacheInBytes: 30 * 1024 * 1024,
        navigateFallback: 'index.html'
      }
    })
  ],
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  server: { fs: { allow: ['..'] } },
  build: { target: 'es2020', chunkSizeWarningLimit: 4000 }
}))
