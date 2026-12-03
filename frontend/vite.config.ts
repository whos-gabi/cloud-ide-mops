import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Monaco (the editor) is a few MB, loaded only when a file is opened.
  build: { chunkSizeWarningLimit: 4096 },
  server: {
    // In dev, forward /api to the local backend (cd backend && npm run dev)
    proxy: {
      '/api': { target: 'http://localhost:3000', ws: true },
    },
  },
})
