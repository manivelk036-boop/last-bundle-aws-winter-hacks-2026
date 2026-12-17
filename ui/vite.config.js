import { defineConfig } from 'vite'
const target = process.env.VITE_API_TARGET || 'http://127.0.0.1:3000'
const proxy = { '/api': target }
export default defineConfig({
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 5173, strictPort: true, proxy },
})
