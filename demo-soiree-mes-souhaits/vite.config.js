import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const demoSrc = path.resolve(__dirname, 'src')

const MOCKS = {
  supabase: path.resolve(demoSrc, 'mock/supabase.js'),
  auth: path.resolve(demoSrc, 'mock/auth.jsx'),
  envoyerInvitation: path.resolve(demoSrc, 'mock/envoyerInvitation.js'),
  itineraire: path.resolve(demoSrc, 'mock/itineraire.js'),
  appConfig: path.resolve(demoSrc, 'mock/app.config.js'),
  destinataires: path.resolve(demoSrc, 'mock/destinatairesAutoRapport.js'),
}

/** Redirige aussi les imports relatifs (./destinatairesAutoRapport, etc.). */
function demoIsolationPlugin() {
  return {
    name: 'demo-soirée-isolation',
    enforce: 'pre',
    resolveId(id) {
      const clean = id.split('?')[0]
      if (clean === '@/lib/supabase' || clean.endsWith('/lib/supabase') || clean.endsWith('/lib/supabase.js')) {
        return MOCKS.supabase
      }
      if (clean === '@/hooks/useAuth' || clean.endsWith('/hooks/useAuth') || clean.endsWith('/hooks/useAuth.jsx')) {
        return MOCKS.auth
      }
      if (clean === '@/lib/envoyerInvitation' || clean.endsWith('/lib/envoyerInvitation') || clean.endsWith('/lib/envoyerInvitation.js')) {
        return MOCKS.envoyerInvitation
      }
      if (clean === '@/lib/itineraire' || clean.endsWith('/lib/itineraire') || clean.endsWith('/lib/itineraire.js')) {
        return MOCKS.itineraire
      }
      if (clean === '@/app.config' || clean.endsWith('/app.config') || clean.endsWith('/app.config.js')) {
        return MOCKS.appConfig
      }
      if (clean.endsWith('/destinatairesAutoRapport') || clean.endsWith('/destinatairesAutoRapport.js')) {
        return MOCKS.destinataires
      }
      return null
    },
  }
}

export default defineConfig({
  plugins: [demoIsolationPlugin(), react()],
  root: __dirname,
  publicDir: path.resolve(__dirname, 'static'),
  resolve: {
    dedupe: ['react', 'react-dom', 'react-router-dom'],
    alias: [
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
