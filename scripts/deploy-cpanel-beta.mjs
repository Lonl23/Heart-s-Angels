#!/usr/bin/env node
/**
 * Publie dist/ directement sur https://appbetaapp.heartsangels.be via cPanel (EX2).
 *
 * Secrets attendus (Cloud Agent / env) :
 *   CPANEL_HOST       URL du panneau cPanel (schéma + hôte + port 2083)
 *   CPANEL_USER
 *   CPANEL_API_TOKEN  (préféré) ou CPANEL_PASSWORD (FTP / session)
 *
 * Dossier distant (relatif au home cPanel) :
 *   CPANEL_BETA_DIR   défaut : appbetaapp.heartsangels.be
 *
 * Ne touche jamais public_html du site public Yapla.
 */
import { execSync } from 'node:child_process'
import {
  createReadStream, existsSync, mkdtempSync, readFileSync, readdirSync,
  statSync, writeFileSync, rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')
const BETA_URL = 'https://appbetaapp.heartsangels.be'
const DEFAULT_DIR = 'appbetaapp.heartsangels.be'

function env(name) {
  return String(process.env[name] || '').trim()
}

function parseHost(raw) {
  const s = raw.replace(/\/$/, '')
  const m = s.match(/^(https?:\/\/)?([^/:]+)(?::(\d+))?$/i)
  if (!m) throw new Error(`CPANEL_HOST invalide`)
  return {
    scheme: (m[1] || 'https://').replace('://', '') || 'https',
    host: m[2],
    port: m[3] || '2083',
    base: `https://${m[2]}:${m[3] || '2083'}`,
  }
}

async function uapi(base, user, token, module, func, params = {}, body) {
  const q = new URLSearchParams(params)
  const url = `${base}/execute/${module}/${func}${q.toString() ? `?${q}` : ''}`
  const headers = { Authorization: `cpanel ${user}:${token}` }
  let payload
  if (body instanceof FormData) {
    payload = { method: 'POST', headers, body }
  } else if (body) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    payload = { method: 'POST', headers, body: new URLSearchParams(body).toString() }
  } else {
    payload = { method: 'GET', headers }
  }
  const res = await fetch(url, payload, { redirect: 'manual' })
  const text = await res.text()
  if (res.status === 401 || res.status === 403 || /access denied/i.test(text)) {
    throw new Error(
      `cPanel ${module}::${func} : accès refusé (${res.status}). `
      + 'Jeton ou mot de passe invalide — mets à jour CPANEL_API_TOKEN / CPANEL_PASSWORD.',
    )
  }
  let data
  try { data = JSON.parse(text) } catch {
    throw new Error(`cPanel ${module}::${func} réponse non JSON (${res.status}) : ${text.slice(0, 120)}`)
  }
  if (!res.ok || data.status === 0) {
    const err = (data.errors && data.errors.join('; ')) || data.error || text.slice(0, 200)
    throw new Error(`cPanel ${module}::${func} : ${err}`)
  }
  return data
}

function walkFiles(dir) {
  const out = []
  function walk(d) {
    for (const name of readdirSync(d)) {
      const p = join(d, name)
      const st = statSync(p)
      if (st.isDirectory()) walk(p)
      else out.push(p)
    }
  }
  walk(dir)
  return out
}

async function deployViaToken({ base, user, token, remoteDir, distDir }) {
  // Vérifie l’accès + existence du dossier bêta
  await uapi(base, user, token, 'Fileman', 'list_files', { dir: remoteDir, include_mime: 0 })

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const tmp = mkdtempSync(join(tmpdir(), 'ha-beta-'))
  const zipName = `ha-beta-upload-${stamp}.zip`
  const zipPath = join(tmp, zipName)
  try {
    execSync(`zip -r -9 -q ${JSON.stringify(zipPath)} . -x ${JSON.stringify('*.map')}`, {
      cwd: distDir,
      stdio: 'inherit',
    })

    const blob = new Blob([readFileSync(zipPath)])
    const form = new FormData()
    form.append('dir', remoteDir)
    form.append('file-1', blob, zipName)

    await uapi(base, user, token, 'Fileman', 'upload_files', {}, form)
    await uapi(base, user, token, 'Fileman', 'extract', {
      sourcefiles: `${remoteDir}/${zipName}`,
      destfiles: remoteDir,
    })
    // Nettoyage archive distante
    try {
      await uapi(base, user, token, 'Fileman', 'trash', {
        files: JSON.stringify([`${remoteDir}/${zipName}`]),
      })
    } catch {
      try {
        await uapi(base, user, token, 'Fileman', 'fileop', {
          op: 'unlink',
          sourcefiles: `${remoteDir}/${zipName}`,
        })
      } catch { /* ignore */ }
    }
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

async function deployViaFtp({ host, user, password, remoteDir, distDir }) {
  // FTP natif via lftp si dispo, sinon curl --ftp
  const files = walkFiles(distDir)
  if (!files.length) throw new Error('dist/ vide')

  // Script lftp : miroir local → distant
  const tmp = mkdtempSync(join(tmpdir(), 'ha-ftp-'))
  const script = join(tmp, 'lftp.txt')
  const remote = remoteDir.replace(/^\/+/, '')
  writeFileSync(script, [
    `open -u ${JSON.stringify(user)},${JSON.stringify(password)} ftp://${host}`,
    `lcd ${JSON.stringify(distDir)}`,
    `cd ${JSON.stringify(remote)}`,
    'mirror -R --delete --verbose --exclude-glob *.map . .',
    'bye',
    '',
  ].join('\n'))
  try {
    execSync(`lftp -f ${JSON.stringify(script)}`, { stdio: 'inherit' })
  } catch (e) {
    throw new Error(
      `FTP échoué (${e.message}). Installe lftp ou fournis un CPANEL_API_TOKEN valide.`,
    )
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

async function main() {
  const hostRaw = env('CPANEL_HOST')
  const user = env('CPANEL_USER')
  const token = env('CPANEL_API_TOKEN')
  const password = env('CPANEL_PASSWORD')
  const remoteDir = env('CPANEL_BETA_DIR') || DEFAULT_DIR
  const distDir = join(root, 'dist')

  if (!hostRaw || !user) {
    console.error('CPANEL_HOST et CPANEL_USER requis.')
    process.exit(1)
  }
  if (!existsSync(join(distDir, 'index.html'))) {
    console.error('dist/index.html manquant — lance npm run build.')
    process.exit(1)
  }

  const { host, base } = parseHost(hostRaw)
  console.log(`cPanel → ${remoteDir} (${BETA_URL})`)

  try {
    if (token) {
      console.log('Auth : API token UAPI…')
      await deployViaToken({ base, user, token, remoteDir, distDir })
    } else if (password) {
      console.log('Auth : FTP (mot de passe)…')
      await deployViaFtp({ host, user, password, remoteDir, distDir })
    } else {
      console.error('Fournis CPANEL_API_TOKEN ou CPANEL_PASSWORD.')
      process.exit(1)
    }
  } catch (e) {
    console.error(String(e.message || e))
    console.error('')
    console.error('Les identifiants cPanel semblent invalides ou sans droit Fileman.')
    console.error('Mets à jour CPANEL_USER / CPANEL_API_TOKEN (ou CPANEL_PASSWORD) dans les secrets Cloud Agent, puis relance.')
    process.exit(2)
  }

  console.log(`OK publié : ${BETA_URL}`)
}

main()
