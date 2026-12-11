#!/usr/bin/env node
/**
 * Construit dist/ puis pack un zip versionné :
 *   appbetaappV1.{x}.dist.zip
 * Incrémente x, met à jour dist-beta/versions.json et docs/appbetaapp-versions.md.
 *
 * Usage :
 *   node scripts/pack-beta-dist.mjs --change "Correction X" --change "Ajout Y"
 *   npm run pack:beta -- --change "…"
 *
 * Options :
 *   --change <texte>   (répétable) entrée du registre pour cette version
 *   --dry-run          n’écrit rien, affiche la prochaine version
 *   --no-build         utilise dist/ déjà présent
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

function parseArgs(argv) {
  const changes = []
  let dryRun = false
  let noBuild = false
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') dryRun = true
    else if (a === '--no-build') noBuild = true
    else if (a === '--change' || a === '-c') {
      const v = argv[++i]
      if (v) changes.push(v)
    } else if (a.startsWith('--change=')) {
      changes.push(a.slice('--change='.length))
    }
  }
  return { changes, dryRun, noBuild }
}

function lireVersions() {
  if (!existsSync(versionsPath)) {
    return { scheme: 'appbetaappV1.{minor}.dist.zip', latest: '0.0', versions: [] }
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
    '# Registre des dist bêta (`appbetaapp`)',
    '',
    'Chaque livraison bêta est un zip nommé :',
    '',
    '`appbetaappV1.{x}.dist.zip`',
    '',
    'À télécharger puis uploader sur cPanel → `appbetaapp.heartsangels.be`.',
    '',
    'Lien raw GitHub :',
    '',
    '`https://raw.githubusercontent.com/Lonl23/Heart-s-Angels/<branche>/appbetaappV1.{x}.dist.zip`',
    '',
    'Si Windows Defender signale Ulthar : faux positif → Autoriser / Restaurer.',
    '',
    'Machine-readable : [`dist-beta/versions.json`](../dist-beta/versions.json)  ',
    'Construction : `npm run pack:beta -- --change "…"`',
    '',
    '---',
    '',
    '## Versions',
    '',
    '| Version | Date (Europe/Brussels) | Fichier | Résumé |',
    '|---------|------------------------|---------|--------|',
  ]
  const sorted = [...data.versions].sort((a, b) => {
    const pa = parseVersion(a.version)
    const pb = parseVersion(b.version)
    return pb.major - pa.major || pb.minor - pa.minor
  })
  for (const v of sorted) {
    const resume = (v.changes && v.changes[0]) ? v.changes[0] : '—'
    const dateCourte = String(v.date || '').slice(0, 16).replace('T', ' ')
    lignes.push(`| **${v.version}** | ${dateCourte} | \`${v.file}\` | ${resume} |`)
  }
  lignes.push('', '---', '', '## Détail', '')
  for (const v of sorted) {
    lignes.push(`### V${v.version} — ${v.dateLabel || v.date || ''}`, '')
    lignes.push(`Fichier : \`${v.file}\`  `)
    if (v.branch) lignes.push(`Branche de build : \`${v.branch}\``, '')
    for (const c of v.changes || []) lignes.push(`- ${c}`)
    lignes.push('')
  }
  lignes.push('> Les zip antérieurs non versionnés (`appbetaapp-dist.zip`) ne font pas partie de ce registre.', '')
  mkdirSync(dirname(registrePath), { recursive: true })
  writeFileSync(registrePath, lignes.join('\n'))
}

function main() {
  const { changes, dryRun, noBuild } = parseArgs(process.argv.slice(2))
  const data = lireVersions()
  const cur = parseVersion(data.latest || '1.0')
  // Première version enregistrée : si latest est 0.0 ou versions vide → 1.0, sinon incrémenter minor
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
  const zipPath = join(root, file)

  if (!changes.length) {
    console.error('Indique au moins une modification : --change "…"')
    process.exit(1)
  }

  console.log(`Prochaine version : ${version} → ${file}`)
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

  if (existsSync(zipPath)) unlinkSync(zipPath)

  // Identifiant clair dans l’archive (limite les faux positifs AV « script pack »).
  const lisezMoi = join(distDir, 'LISEZMOI-BETA.txt')
  writeFileSync(lisezMoi, [
    'Heart’s Angels — distribution bêta (application web)',
    `Fichier : ${file}`,
    `Version : ${version}`,
    `Branche : ${brancheGit() || '—'}`,
    `Date : ${dateLibelleBruxelles()}`,
    '',
    'Contenu : SPA Vite/React (HTML, CSS, JS, assets).',
    'Pas d’exécutable Windows (.exe). Déployer sur le sous-domaine bêta.',
    'Si Windows Defender signale Trojan:Script/Ulthar.* : faux positif fréquent',
    'sur les bundles JS minifiés — autoriser le fichier (Menaces autorisées).',
    '',
  ].join('\n'))

  // Compression deflate (-9) : moins de faux positifs que le zip « store » (non compressé).
  execSync(`zip -r -9 -q ${JSON.stringify(zipPath)} . -x ${JSON.stringify('*.map')}`, {
    cwd: distDir,
    stdio: 'inherit',
  })

  // Alias « latest » pour outils anciens (optionnel)
  const legacy = join(root, 'appbetaapp-dist.zip')
  try { copyFileSync(zipPath, legacy) } catch { /* ignore */ }

  const entry = {
    version,
    file,
    date: dateBruxellesIso(),
    dateLabel: dateLibelleBruxelles(),
    branch: brancheGit(),
    changes,
  }
  data.latest = version
  data.scheme = 'appbetaappV1.{minor}.dist.zip'
  data.versions = [...(data.versions || []).filter(v => v.version !== version), entry]

  mkdirSync(dirname(versionsPath), { recursive: true })
  writeFileSync(versionsPath, `${JSON.stringify(data, null, 2)}\n`)
  ecrireRegistreMd(data)

  console.log(`OK ${file}`)
  console.log(`Raw : https://raw.githubusercontent.com/Lonl23/Heart-s-Angels/${entry.branch || 'main'}/${file}`)
}

main()
