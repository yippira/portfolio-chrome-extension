import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { crx } from '@crxjs/vite-plugin'
import manifest from './src/manifest.config.ts'

const src = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig({
  plugins: [react(), crx({ manifest })],
  resolve: {
    alias: { '@': src },
  },
  build: {
    target: 'esnext',
    sourcemap: true,
    rollupOptions: {
      input: {
        // Standalone full-page dashboard, opened via chrome.tabs.create.
        // Popup and options pages are discovered automatically from the manifest.
        dashboard: 'src/ui/dashboard/index.html',
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
})
