import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// During development the API runs on :5000. In production Flask (or Nginx) serves the built files.
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:5000',
      '/socket.io': { target: 'http://localhost:5000', ws: true },
    },
  },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
})
