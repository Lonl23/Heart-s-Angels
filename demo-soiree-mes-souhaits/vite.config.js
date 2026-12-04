import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const demoSrc = path.resolve(__dirname, 'src')

export default defineConfig({
  plugins: [react()],
  root: __dirname,
  publicDir: path.resolve(__dirname, 'static'),
  resolve: {
    dedupe: ['react', 'react-dom', 'react-router-dom'],
    alias: [
      { find: '@/lib/supabase', replacement: path.resolve(demoSrc, 'mock/supabase.js') },
      { find: '@/hooks/useAuth', replacement: path.resolve(demoSrc, 'mock/auth.jsx') },
      { find: '@/lib/envoyerInvitation', replacement: path.resolve(demoSrc, 'mock/envoyerInvitation.js') },
      { find: '@', replacement: path.resolve(repoRoot, 'src') },
      // Une seule instance React (sinon le contexte Auth est perdu entre démo et modules app)
      { find: 'react-dom/client', replacement: path.resolve(repoRoot, 'node_modules/react-dom/client.js') },
      { find: 'react-dom', replacement: path.resolve(repoRoot, 'node_modules/react-dom') },
      { find: 'react/jsx-runtime', replacement: path.resolve(repoRoot, 'node_modules/react/jsx-runtime.js') },
      { find: 'react/jsx-dev-runtime', replacement: path.resolve(repoRoot, 'node_modules/react/jsx-dev-runtime.js') },
      { find: 'react', replacement: path.resolve(repoRoot, 'node_modules/react') },
      { find: 'react-router-dom', replacement: path.resolve(repoRoot, 'node_modules/react-router-dom') },
    ],
  },
  server: {
    fs: { allow: [repoRoot, __dirname] },
  },
  preview: {
    outDir: 'public',
  },
  build: {
    outDir: 'public',
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'index.html'),
    },
  },
})
