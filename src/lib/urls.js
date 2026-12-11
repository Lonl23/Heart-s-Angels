import config from '@/app.config'
import {
  HOST_APP_BETA,
  URL_APP_BETA,
  URL_APP_PROD,
  origineAutorisee,
} from '@/lib/environnement'

/** Liens envoyés ou copiés : toujours la prod, quel que soit l’écran d’où on part. */
function urlLiens() {
  return URL_APP_PROD
}

/** Origine publique : la fenêtre si elle est autorisée (bêta / prod), sinon la config. Pas capacitor://. */
export function urlBasePublique() {
  const fromWindow = typeof window !== 'undefined' ? origineAutorisee(window.location.origin) : ''
  const h = typeof window !== 'undefined' ? String(window.location.hostname || '').toLowerCase() : ''
  if (h === HOST_APP_BETA) return fromWindow || URL_APP_BETA
  if (fromWindow) return fromWindow
  const fromConfig = origineAutorisee(config.domaine)
    || String(config.domaine || '').trim().replace(/\/$/, '')
  return fromConfig || URL_APP_PROD
}

/** Adresse publique de l’espace partenaire, à coller sur le site ou à envoyer. */
export function urlAccesPartenaire() {
  return `${urlLiens()}/login/partenaire`
}

/** Lien public d’inscription à une soirée / ouverture (Facebook, WhatsApp…). */
export function urlEvenementOuvert(token) {
  const t = String(token || '').trim()
  return t ? `${urlBasePublique()}/soiree/${encodeURIComponent(t)}` : `${urlBasePublique()}/soiree`
}

/** Lien d’inscription : le destinataire n’a plus qu’à choisir son mot de passe. */
export function urlInvitation(code, email, { partenaire = false } = {}) {
  const params = new URLSearchParams()
  const c = String(code || '').trim()
  const e = String(email || '').trim()
  if (c) params.set('code', c)
  if (e) params.set('email', e)
  const path = partenaire ? '/inscription/partenaire' : '/inscription'
  const q = params.toString()
  return q ? `${urlLiens()}${path}?${q}` : `${urlLiens()}${path}`
}

/** Écran de connexion public (volontaire ou partenaire). */
export function urlConnexion({ partenaire = false } = {}) {
  return partenaire ? `${urlLiens()}/login/partenaire` : `${urlLiens()}/login`
}

export function audienceModeEmploi({ partenaire, typeBenevole, role } = {}) {
  if (partenaire) return 'partenaire'
  const t = String(typeBenevole || role || '')
  if (t === 'medical' || t === 'volontaire_medical') return 'volontaire_medical'
  return 'volontaire_non_medical'
}

export function urlModeEmploi(typeBenevole, fichier) {
  if (fichier) return `${urlLiens()}/guides/${encodeURIComponent(fichier)}`
  const t = String(typeBenevole || '')
  const medical = t === 'medical' || t === 'volontaire_medical'
  const nom = medical
    ? 'Mode-emploi-volontaire-medical.pdf'
    : 'Mode-emploi-volontaire-non-medical.pdf'
  return `${urlLiens()}/guides/${nom}`
}

/** Texte du mail d’invitation (copie manuelle). Les boutons PDF sont gérés par l’edge selon IT → Modes d’emploi. */
export function messageInvitation({ prenom, partenaire, nomInstitution, typeBenevole } = {}) {
  if (partenaire) {
    const inst = nomInstitution ? ` « ${nomInstitution} »` : ''
    return `Bonjour${prenom ? ` ${prenom}` : ''},

Votre institution${inst} est reconnue comme partenaire de Heart's Angels.

Cliquez sur « Activer l’accès » dans le mail (valable 7 jours) pour choisir un mot de passe.

Ensuite, connectez-vous avec le nom exact de l’institution, votre e-mail professionnel et ce mot de passe.

Les modes d’emploi configurés pour les partenaires sont proposés dans le mail (IT → Modes d’emploi).

Heart's Angels ASBL`
  }
  const salut = prenom ? `Bonjour ${prenom},` : 'Bonjour,'
  return `${salut}

Pour créer ton compte Heart's Angels, clique sur « Crée ton compte » dans le mail (valable 7 jours). Il te suffit ensuite de choisir un mot de passe.

Les modes d’emploi configurés pour ton type d’accès (${audienceModeEmploi({ typeBenevole }) === 'volontaire_medical' ? 'volontaire médical' : 'volontaire non médical'}) se téléchargent via les boutons du mail.

Heart's Angels ASBL`
}

export async function copierTexte(texte) {
  const t = String(texte || '')
  if (!t) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(t)
      return true
    }
  } catch { /* repli ci-dessous */ }
  try {
    const el = document.createElement('textarea')
    el.value = t
    el.setAttribute('readonly', '')
    el.style.position = 'fixed'
    el.style.left = '-9999px'
    document.body.appendChild(el)
    el.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(el)
    return ok
  } catch {
    return false
  }
}
