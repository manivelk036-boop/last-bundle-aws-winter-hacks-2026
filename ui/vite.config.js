import { defineConfig } from 'vite'
const target = process.env.VITE_API_TARGET || 'http://127.0.0.1:3000'
const proxy = { '/api': target }
export default defineConfig({
  // Relative base so the build works on GitHub Pages subpaths
  // (manivelk036-boop.github.io/last-bundle-aws-winter-hacks-2026/)
  // as well as at a domain root.
  base: './',
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 5173, strictPort: true, proxy },
})
