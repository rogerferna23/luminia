import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// En local, /api se manda al servidor de DelegaSales (en Vercel lo hace vercel.json).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: 'https://delegasales-production.up.railway.app', changeOrigin: true } } },
})
