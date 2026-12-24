import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

// onnxruntime-web references its WASM with new URL(...), so Vite emits a copy
// into assets/. The app loads the runtime from /voice/ort instead (see
// src/lib/voice.ts), so that copy is dead weight (~26 MB): drop it.
const dropBundledOrtWasm = (): Plugin => ({
  name: 'xcape-drop-bundled-ort-wasm',
  apply: 'build',
  generateBundle(_opts, bundle) {
    for (const f of Object.keys(bundle)) if (/^assets\/ort-wasm.*\.wasm$/.test(f)) delete bundle[f]
  },
})

// Dev only: onnxruntime imports its runtime with import(url) at run time, and
// Vite's dev server adds `?import` to that request, then refuses it because the
// file lives in public/ ("should not be imported from source code"). Serve the
// voice runtime as the plain static file it is. The built app is unaffected.
const serveVoiceRuntime = (): Plugin => ({
  name: 'xcape-serve-voice-runtime',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url?.startsWith('/voice/ort/') && /[?&]import\b/.test(req.url)) req.url = req.url.split('?')[0]
      next()
    })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), dropBundledOrtWasm(), serveVoiceRuntime()],
  resolve: {
    alias: {
      // The redaction engine is imported straight from source — same crypto
      // (Web Crypto) runs in the Vite dev server, the browser, and the Tauri
      // webview, with no build step in between.
      '@engine': fileURLToPath(new URL('../engine/src/index.ts', import.meta.url)),
    },
  },
  // Tauri integration: keep Vite on a fixed port that matches tauri.conf.json's
  // devUrl, and don't let Vite clear Tauri's Rust build output.
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true,
  },
})
