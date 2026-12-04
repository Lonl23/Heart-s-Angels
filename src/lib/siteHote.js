/** Hôte du site officiel de production (pas la bêta). */
export function estSiteOfficielProd(hostname = typeof location !== 'undefined' ? location.hostname : '') {
  const h = String(hostname || '').toLowerCase().trim()
  if (!h || h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local')) return false
  if (h.includes('appbetaapp')) return false
  // Canaux Firebase « beta »
  if (h.includes('--beta') || /(^|\.)beta[.-]/.test(h)) return false
  return (
    h === 'app.heartsangels.be'
    || h === 'www.app.heartsangels.be'
    || h === 'heart-s-angels.web.app'
    || h === 'heart-s-angels.firebaseapp.com'
  )
}

export const CLE_MAINTENANCE_SITE_PROD = 'site_prod'

export const MESSAGE_SITE_PROD_DEFAUT =
  'Le site officiel Heart’s Angels est en maintenance. Merci de réessayer plus tard.'
