/** Adresses officielles de l’application (cPanel EX2, dossiers dédiés). */
export const HOST_APP_PROD = 'app.heartsangels.be'
export const HOST_APP_BETA = 'appbetaapp.heartsangels.be'
export const URL_APP_PROD = 'https://app.heartsangels.be'
export const URL_APP_BETA = 'https://appbetaapp.heartsangels.be'

/** Hôtes considérés comme la production (pas de pastille Bêta). */
const HOSTS_PROD = new Set([
  HOST_APP_PROD,
  'www.heartsangels.be',
  'heartsangels.be',
])

/**
 * Origine https autorisée pour liens d’invitation / redirections.
 * Prod, bêta cPanel, et localhost uniquement (plus de Firebase / .web.app).
 */
export function origineAutorisee(origine) {
  const raw = String(origine || '').trim().replace(/\/$/, '')
  if (!raw) return ''
  let u
  try { u = new URL(raw) } catch { return '' }
  const h = u.hostname.toLowerCase()
  const local = h === 'localhost' || h === '127.0.0.1'
  if (local && (u.protocol === 'http:' || u.protocol === 'https:')) return raw
  if (u.protocol !== 'https:') return ''
  if (h === HOST_APP_PROD || h === HOST_APP_BETA) return `${u.protocol}//${h}`
  return ''
}

/** Pastille Bêta : `appbetaapp.heartsangels.be` ou localhost. Prod = `app.heartsangels.be`. */
export function afficherBadgeBeta(hostname) {
  const raw = hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  const h = String(raw || '').toLowerCase()
  if (!h) return false
  if (h === HOST_APP_BETA) return true
  if (HOSTS_PROD.has(h)) return false
  return true
}
