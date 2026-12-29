import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// During development the API runs on :5000. In production Flask (or Nginx) serves the built files.
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    port: Number(process.env.VITE_PORT || 5173),
    strictPort: true,
    watch: {
      ignored: ['**/cypress/**'],
    },
    proxy: {
      '/api': `http://127.0.0.1:${process.env.API_PORT || 5000}`,
      '/socket.io': { target: `http://127.0.0.1:${process.env.API_PORT || 5000}`, ws: true },
    },
  },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
})
