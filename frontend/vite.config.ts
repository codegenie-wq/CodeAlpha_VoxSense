import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:8765' } },
  build: { rollupOptions: { output: { manualChunks(id) {
    if (id.includes('/zrender/')) return 'chart-renderer'
    if (id.includes('/echarts/')) return 'scientific-charts'
  } } } },
})
