import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
export default defineConfig({
  plugins: [preact()],
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2500 },
  server: { fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:8080', '/a/': 'http://localhost:8080', '/ws': { target: 'ws://localhost:8080', ws: true } } },
})
