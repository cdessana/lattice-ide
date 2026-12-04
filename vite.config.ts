import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:4310',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:4310',
        ws: true,
      },
    },
  },
})
