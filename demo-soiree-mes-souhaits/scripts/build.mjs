/**
 * En monorepo : vite build vers public/.
 * Sur l’hébergeur (dossier démo seul) : on garde le public/ déjà commité.
 */
import { existsSync } from 'fs'
import { execSync } from 'child_process'
import { fileURLToPath } from 'url'
import path from 'path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const parentSrc = path.resolve(root, '../src')
const parentReact = path.resolve(root, '../node_modules/react')
const publicIndex = path.resolve(root, 'public/index.html')

process.chdir(root)

const canVite = existsSync(parentSrc) && existsSync(parentReact)
if (canVite) {
  execSync('npx vite build', { stdio: 'inherit' })
  execSync('mkdir -p public/affiche && cp affiche/index.html public/affiche/', { stdio: 'inherit' })
  process.exit(0)
}

if (!existsSync(publicIndex)) {
  console.error('Build isolé : public/index.html manquant. Rebuild dans le monorepo puis committe public/.')
  process.exit(1)
}

execSync('mkdir -p public/affiche && cp affiche/index.html public/affiche/', { stdio: 'inherit' })
console.log('Build isolé : public/ commité réutilisé (pas de ../src sur l’hébergeur).')
