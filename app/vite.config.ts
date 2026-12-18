import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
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
