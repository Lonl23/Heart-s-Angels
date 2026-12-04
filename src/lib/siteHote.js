/** Hôte du site officiel de production (pas la bêta). */
export function estSiteOfficielProd(hostname = typeof location !== 'undefined' ? location.hostname : '') {
  const h = String(hostname || '').toLowerCase().trim()
  if (!h || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local')) return false
  if (estSiteBeta(h)) return false
  return (
    h === 'app.heartsangels.be'
    || h === 'www.app.heartsangels.be'
    || h === 'heart-s-angels.web.app'
    || h === 'heart-s-angels.firebaseapp.com'
  )
}

/** Bêta cPanel / canal Firebase beta (hors localhost). */
export function estSiteBeta(hostname = typeof location !== 'undefined' ? location.hostname : '') {
  const h = String(hostname || '').toLowerCase().trim()
  if (!h) return false
  if (h.includes('appbetaapp')) return true
  if (h.includes('heart-s-angels--beta')) return true
  if (/(^|\.)beta[.-]/.test(h) && h.includes('heartsangels')) return true
  return false
}

export function estHoteLocal(hostname = typeof location !== 'undefined' ? location.hostname : '') {
  const h = String(hostname || '').toLowerCase().trim()
  return !h || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local')
}

export const CLE_MAINTENANCE_SITE_PROD = 'site_prod'

export const MESSAGE_SITE_PROD_DEFAUT =
  'L’application officielle Heart’s Angels est en maintenance. Merci de réessayer plus tard. Si vous disposez d’un accès à la version bêta, vous pouvez l’utiliser en attendant.'

export const MESSAGE_BETA_REFUS =
  'Vous n’avez pas accès à la version bêta. Demandez l’autorisation à l’équipe informatique, ou utilisez le site officiel.'
