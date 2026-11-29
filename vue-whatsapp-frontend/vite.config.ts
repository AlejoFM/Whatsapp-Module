import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// En desarrollo todo sale por el mismo origen: /api → gateway Laravel, /socket.io → servicio Node.
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    port: 8080,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
      '/socket.io': { target: 'http://127.0.0.1:3000', ws: true, changeOrigin: true }
    }
  },
  preview: { port: 8080 }
})
