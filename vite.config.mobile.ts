import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const src = fileURLToPath(new URL('./src', import.meta.url))

/**
 * Mobile (Capacitor) build — a plain single-page app, no crxjs / manifest.
 * Output goes to `dist-mobile/`, which `capacitor.config.ts` points at.
 */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': src } },
  root: 'src/mobile',
  build: {
    target: 'es2020',
    outDir: fileURLToPath(new URL('./dist-mobile', import.meta.url)),
    emptyOutDir: true,
    sourcemap: false,
  },
})
