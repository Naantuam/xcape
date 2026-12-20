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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), dropBundledOrtWasm()],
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
