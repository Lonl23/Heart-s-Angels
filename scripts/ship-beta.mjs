#!/usr/bin/env node
/**
 * Livraison bêta sans téléchargement zip (évite Windows Defender / Ulthar).
 *
 * Par défaut :
 *   1. vite build
 *   2. firebase hosting:channel:deploy beta (URL live)
 *   3. met à jour dist-beta/versions.json + docs/appbetaapp-versions.md
 *
 * Usage :
 *   npm run ship:beta -- --change "…"
 *   npm run ship:beta -- --change "…" --no-deploy   # build + registre seulement
 *   npm run ship:beta -- --change "…" --zip         # ajoute aussi un zip (cPanel / secours)
 *
 * Ne plus utiliser raw.githubusercontent.com pour les zips : faux positifs AV.
 */
import { execSync } from 'node:child_process'
import {
  copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')
const versionsPath = join(root, 'dist-beta', 'versions.json')
const registrePath = join(root, 'docs', 'appbetaapp-versions.md')
const BETA_SITE = 'https://appbetaapp.heartsangels.be'
const PROJECT = 'heart-s-angels'
const CHANNEL = 'beta'

function parseArgs(argv) {
  const changes = []
  let dryRun = false
  let noBuild = false
  let noDeploy = false
  let withZip = false
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') dryRun = true
    else if (a === '--no-build') noBuild = true
    else if (a === '--no-deploy') noDeploy = true
    else if (a === '--zip') withZip = true
    else if (a === '--change' || a === '-c') {
      const v = argv[++i]
      if (v) changes.push(v)
    } else if (a.startsWith('--change=')) {
      changes.push(a.slice('--change='.length))
    }
  }
  return { changes, dryRun, noBuild, noDeploy, withZip }
}

function lireVersions() {
  if (!existsSync(versionsPath)) {
    return { scheme: 'firebase-channel+optionnel-zip', latest: '0.0', versions: [] }
  }
  return JSON.parse(readFileSync(versionsPath, 'utf8'))
}

function parseVersion(v) {
  const m = String(v || '1.0').match(/^(\d+)\.(\d+)$/)
  if (!m) return { major: 1, minor: 0 }
  return { major: Number(m[1]), minor: Number(m[2]) }
}

function fmtVersion(major, minor) {
  return `${major}.${minor}`
}

function dateBruxellesIso() {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Brussels',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(fmt.formatToParts(new Date()).map(p => [p.type, p.value]))
  const localAsUtc = new Date(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`)
  const diffMin = Math.round((localAsUtc.getTime() - Date.now()) / 60000)
  const sign = diffMin >= 0 ? '+' : '-'
  const abs = Math.abs(diffMin)
  const oh = String(Math.floor(abs / 60)).padStart(2, '0')
  const om = String(abs % 60).padStart(2, '0')
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${sign}${oh}:${om}`
}

function dateLibelleBruxelles() {
  return new Intl.DateTimeFormat('fr-BE', {
    timeZone: 'Europe/Brussels',
    day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date())
}

function brancheGit() {
  try {
    return execSync('git rev-parse --abbrev-ref HEAD', { cwd: root, encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

function ecrireRegistreMd(data) {
  const lignes = [
    '# Registre des livraisons bêta',
    '',
    '**Livraison normale : URL Firebase (pas de téléchargement).**',
    '',
    `- Site cible : [${BETA_SITE}](${BETA_SITE})`,
    '- Commande : `npm run ship:beta -- --change "…"`',
    '- Canal Firebase : `beta` (projet `heart-s-angels`)',
    '',
    'Les zip `appbetaappV1.x.dist.zip` sont **optionnels** (`--zip`) réservés au secours cPanel.',
    'Ne plus télécharger depuis `raw.githubusercontent.com` : Windows Defender signale souvent un faux positif (`Trojan:Script/Ulthar`).',
    '',
    'Machine-readable : [`dist-beta/versions.json`](../dist-beta/versions.json)',
    '',
    '---',
    '',
    '## Versions',
    '',
    '| Version | Date (Europe/Brussels) | Livraison | Résumé |',
    '|---------|------------------------|-----------|--------|',
  ]
  const sorted = [...data.versions].sort((a, b) => {
    const pa = parseVersion(a.version)
    const pb = parseVersion(b.version)
    return pb.major - pa.major || pb.minor - pa.minor
  })
  for (const v of sorted) {
    const resume = (v.changes && v.changes[0]) ? v.changes[0] : '—'
    const dateCourte = String(v.date || '').slice(0, 16).replace('T', ' ')
    const livr = v.url || (v.file ? `\`${v.file}\`` : '—')
    lignes.push(`| **${v.version}** | ${dateCourte} | ${livr} | ${resume} |`)
  }
  lignes.push('', '---', '', '## Détail', '')
  for (const v of sorted) {
    lignes.push(`### V${v.version} — ${v.dateLabel || v.date || ''}`, '')
    if (v.url) lignes.push(`URL : ${v.url}  `)
    if (v.file) lignes.push(`Zip (optionnel) : \`${v.file}\`  `)
    if (v.branch) lignes.push(`Branche de build : \`${v.branch}\``, '')
    for (const c of v.changes || []) lignes.push(`- ${c}`)
    lignes.push('')
  }
  lignes.push(
    '> Anciens zip raw GitHub : à éviter. Préférer l’URL Firebase / appbetaapp.',
    '',
  )
  mkdirSync(dirname(registrePath), { recursive: true })
  writeFileSync(registrePath, lignes.join('\n'))
}

function deployFirebaseChannel() {
  const out = execSync(
    `npx -y firebase-tools@latest hosting:channel:deploy ${CHANNEL} --expires 30d --project ${PROJECT} --json`,
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 20 * 1024 * 1024 },
  )
  try {
    const parsed = JSON.parse(out)
    const url = parsed?.result?.url
      || parsed?.result?.[CHANNEL]?.url
      || parsed?.url
      || ''
    return { ok: true, url: String(url || ''), raw: parsed }
  } catch {
    // Sortie non JSON : tenter d’extraire une URL
    const m = String(out).match(/https:\/\/[^\s"]+web\.app[^\s"]*/i)
      || String(out).match(/https:\/\/[^\s"]+firebaseapp\.com[^\s"]*/i)
    return { ok: true, url: m ? m[0] : '', raw: out }
  }
}

function packZipOptionnel(version, file) {
  const distDir = join(root, 'dist')
  const zipPath = join(root, file)
  if (existsSync(zipPath)) unlinkSync(zipPath)
  const lisezMoi = join(distDir, 'LISEZMOI-BETA.txt')
  writeFileSync(lisezMoi, [
    'Heart’s Angels — archive secours cPanel (optionnelle)',
    `Version : ${version}`,
    `Fichier : ${file}`,
    '',
    'Préférer https://appbetaapp.heartsangels.be (déploiement Firebase).',
    'Ce zip n’est fourni que pour un upload manuel cPanel.',
    '',
  ].join('\n'))
  execSync(`zip -r -9 -q ${JSON.stringify(zipPath)} . -x ${JSON.stringify('*.map')}`, {
    cwd: distDir,
    stdio: 'inherit',
  })
  const legacy = join(root, 'appbetaapp-dist.zip')
  try { copyFileSync(zipPath, legacy) } catch { /* ignore */ }
  return zipPath
}

function main() {
  const { changes, dryRun, noBuild, noDeploy, withZip } = parseArgs(process.argv.slice(2))
  if (!changes.length) {
    console.error('Indique au moins une modification : --change "…"')
    process.exit(1)
  }

  const data = lireVersions()
  const cur = parseVersion(data.latest || '1.0')
  let nextMajor = cur.major || 1
  let nextMinor = cur.minor
  if (!data.versions?.length || data.latest === '0.0') {
    nextMajor = 1
    nextMinor = 0
  } else {
    nextMinor = cur.minor + 1
  }
  const version = fmtVersion(nextMajor, nextMinor)
  const file = `appbetaappV${nextMajor}.${nextMinor}.dist.zip`

  console.log(`Prochaine version : ${version}`)
  console.log(`Livraison : Firebase channel « ${CHANNEL} »${withZip ? ' + zip optionnel' : ' (sans zip)'}`)
  if (dryRun) return

  if (!noBuild) {
    console.log('npm run build…')
    execSync('npm run build', { cwd: root, stdio: 'inherit' })
  }
  const distDir = join(root, 'dist')
  if (!existsSync(join(distDir, 'index.html'))) {
    console.error('dist/index.html manquant — lance un build.')
    process.exit(1)
  }

  let url = BETA_SITE
  let deployOk = false
  if (!noDeploy) {
    console.log(`firebase hosting:channel:deploy ${CHANNEL}…`)
    try {
      const res = deployFirebaseChannel()
      deployOk = true
      if (res.url) url = res.url
      console.log(res.url ? `Canal publié : ${res.url}` : 'Canal publié (URL non parsée — voir sortie Firebase).')
    } catch (e) {
      const msg = String(e?.stderr || e?.message || e)
      console.error('Déploiement Firebase impossible :', msg.slice(0, 800))
      console.error('Connecte Firebase (`firebase login`) ou fournis FIREBASE_TOKEN, puis relance.')
      console.error('Astuce : `npm run ship:beta -- --change "…" --no-deploy` pour enregistrer sans déployer.')
      process.exit(2)
    }
  } else {
    console.log('Déploiement ignoré (--no-deploy).')
  }

  let zipFile = null
  if (withZip) {
    console.log('Pack zip optionnel…')
    packZipOptionnel(version, file)
    zipFile = file
  }

  const entry = {
    version,
    delivery: 'firebase',
    url,
    site: BETA_SITE,
    date: dateBruxellesIso(),
    dateLabel: dateLibelleBruxelles(),
    branch: brancheGit(),
    changes: [
      ...changes,
      deployOk
        ? 'Livré via Firebase Hosting (canal beta) — pas de téléchargement zip'
        : 'Registre sans déploiement Firebase (--no-deploy)',
    ],
  }
  if (zipFile) entry.file = zipFile

  data.latest = version
  data.scheme = 'firebase-channel+optionnel-zip'
  data.primary = BETA_SITE
  data.versions = [...(data.versions || []).filter(v => v.version !== version), entry]

  mkdirSync(dirname(versionsPath), { recursive: true })
  writeFileSync(versionsPath, `${JSON.stringify(data, null, 2)}\n`)
  ecrireRegistreMd(data)

  console.log(`OK V${version}`)
  console.log(`Ouvrir : ${url}`)
  console.log(`Site : ${BETA_SITE}`)
  if (zipFile) console.log(`Zip secours : ${zipFile}`)
}

main()
