#!/usr/bin/env node
/**
 * Livraison bêta → https://appbetaapp.heartsangels.be (cPanel EX2).
 *
 * Par défaut :
 *   1. vite build
 *   2. upload cPanel (CPANEL_* secrets) — pas de zip à télécharger
 *   3. registre dist-beta/versions.json + docs/appbetaapp-versions.md
 *
 * Usage :
 *   npm run ship:beta -- --change "…"
 *   npm run ship:beta -- --change "…" --no-deploy   # build + registre seulement
 *   npm run ship:beta -- --change "…" --zip         # ajoute un zip local (secours manuel)
 *
 * Ne plus télécharger depuis raw.githubusercontent.com (faux positifs Defender).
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
    return { scheme: 'cpanel-direct+optionnel-zip', latest: '0.0', versions: [] }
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
    '**Livraison normale : publication directe cPanel** (pas de téléchargement zip).',
    '',
    `- Site : [${BETA_SITE}](${BETA_SITE})`,
    '- Commande : `npm run ship:beta -- --change "…"`',
    '- Secrets : `CPANEL_HOST`, `CPANEL_USER`, `CPANEL_API_TOKEN` (ou `CPANEL_PASSWORD`)',
    '',
    'Zip local optionnel uniquement avec `--zip` (secours manuel).',
    'Ne plus télécharger depuis `raw.githubusercontent.com` (faux positifs Windows Defender Ulthar).',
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
  lignes.push('> Préférer la publication cPanel directe. Zip raw GitHub = à éviter.', '')
  mkdirSync(dirname(registrePath), { recursive: true })
  writeFileSync(registrePath, lignes.join('\n'))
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
    `Préférer la publication auto vers ${BETA_SITE}.`,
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
  console.log(`Livraison : cPanel ${BETA_SITE}${withZip ? ' + zip local' : ''}`)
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

  let deployOk = false
  if (!noDeploy) {
    console.log('Publication cPanel…')
    try {
      execSync('node scripts/deploy-cpanel-beta.mjs', { cwd: root, stdio: 'inherit' })
      deployOk = true
    } catch {
      console.error('Échec publication cPanel.')
      console.error('Vérifie / mets à jour les secrets CPANEL_* puis relance.')
      console.error('Ou : npm run ship:beta -- --change "…" --no-deploy')
      process.exit(2)
    }
  } else {
    console.log('Déploiement ignoré (--no-deploy).')
  }

  let zipFile = null
  if (withZip) {
    console.log('Pack zip local optionnel…')
    packZipOptionnel(version, file)
    zipFile = file
  }

  const entry = {
    version,
    delivery: 'cpanel',
    url: BETA_SITE,
    site: BETA_SITE,
    date: dateBruxellesIso(),
    dateLabel: dateLibelleBruxelles(),
    branch: brancheGit(),
    changes: [
      ...changes,
      deployOk
        ? 'Publié directement sur appbetaapp.heartsangels.be (cPanel) — pas de zip'
        : 'Registre sans déploiement cPanel (--no-deploy)',
    ],
  }
  if (zipFile) entry.file = zipFile

  data.latest = version
  data.scheme = 'cpanel-direct+optionnel-zip'
  data.primary = BETA_SITE
  data.versions = [...(data.versions || []).filter(v => v.version !== version), entry]

  mkdirSync(dirname(versionsPath), { recursive: true })
  writeFileSync(versionsPath, `${JSON.stringify(data, null, 2)}\n`)
  ecrireRegistreMd(data)

  console.log(`OK V${version}`)
  console.log(`Ouvrir : ${BETA_SITE}`)
  if (zipFile) console.log(`Zip local : ${zipFile}`)
}

main()
