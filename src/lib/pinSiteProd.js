/** PIN informatique pour déverrouiller le site officiel en maintenance : 7 chiffres. */

export const PIN_SITE_LONGUEUR = 7
export const CLE_SESSION_SITE_PROD = 'ha_site_prod_pin_until'

export const PIN_SITE_REGLES =
  '7 chiffres. Pas de suite, pas de miroir, pas deux fois le même chiffre d’affilée.'

export function chiffresPinSite(brut) {
  return String(brut || '').replace(/\D/g, '').slice(0, PIN_SITE_LONGUEUR)
}

export function validerPinSiteProd(pin) {
  const p = chiffresPinSite(pin)
  if (p.length !== PIN_SITE_LONGUEUR) return 'Le code doit contenir exactement 7 chiffres.'
  for (let i = 1; i < p.length; i++) {
    if (p[i] === p[i - 1]) return 'Deux chiffres identiques ne peuvent pas se suivre.'
  }
  if (p === [...p].reverse().join('')) return 'Le code ne peut pas être un nombre miroir.'
  const diffs = []
  for (let i = 1; i < p.length; i++) diffs.push(Number(p[i]) - Number(p[i - 1]))
  if (diffs.every(d => d === 1) || diffs.every(d => d === -1)) {
    return 'Le code ne peut pas être une suite de chiffres.'
  }
  return null
}

export function siteProdDeverrouilleLocalement() {
  try {
    const until = Number(sessionStorage.getItem(CLE_SESSION_SITE_PROD) || 0)
    if (!Number.isFinite(until) || until <= Date.now()) {
      if (until) sessionStorage.removeItem(CLE_SESSION_SITE_PROD)
      return false
    }
    return true
  } catch {
    return false
  }
}

export function poserDeverrouillageSiteProd(minutes = 240) {
  const until = Date.now() + Math.max(1, Number(minutes) || 240) * 60 * 1000
  try {
    sessionStorage.setItem(CLE_SESSION_SITE_PROD, String(until))
  } catch { /* */ }
  return until
}

/** À appeler quand la prod est rouverte : un nouveau « HS » exigera le PIN. */
export function effacerDeverrouillageSiteProd() {
  try {
    sessionStorage.removeItem(CLE_SESSION_SITE_PROD)
  } catch { /* */ }
}
