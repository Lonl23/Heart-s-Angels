import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { estResponsableAsblDepuisFiche, peutEditerEvenementsInternesDepuisFiche, peutEncoderDisposPourAutruiDepuisFiche } from '@/modules/fiche/ficheSchema'
import { poserPreuve } from '@/lib/deuxFacteurs'
import { poserPreuveWebauthn } from '@/lib/webauthn'
import { activiteFraiche, toucherActivite, effacerConfiance } from '@/lib/sessionApp'
import { cleAppareil } from '@/lib/appareil'
import { demarrerPresence } from '@/lib/presence'

const AuthContext = createContext(null)

// Identités de compte (énuméré role_utilisateur). Qualifications ≠ rôle.
const STAFF = ['admin','president','coordinateur','tresorier','secretaire',
               'volontaire_medical','volontaire_non_medical']
const ADMINS  = ['admin','president']

/** Équipe autorisée directement à la préparation (sans motif). */
const ROLES_EQUIPE_PREPARATION = [
  'recolteur_souhait',
  'coord_transport', 'coord_transport_adjoint',
  'resp_logistique', 'resp_logistique_adjoint',
  // Informatique : souhait de formation (et tests) toujours accessible.
  'resp_informatique', 'resp_informatique_adjoint',
]
/** Anciens rôles élargis : voient encore le module, mais motif si hors équipe. */
const ROLES_VOIR_SOUHAITS = [
  'president', 'vice_president',
  'resp_informatique', 'resp_informatique_adjoint',
  'coord_transport', 'coord_transport_adjoint',
  'resp_logistique', 'resp_logistique_adjoint',
  'recolteur_souhait',
  'coord_medical', 'coord_medical_adjoint', 'coordinateur_medical',
]
const CLE_MOTIF_PREPARATION = 'ha-prep-souhait-motif'

export function aMotifPreparationSession() {
  try { return sessionStorage.getItem(CLE_MOTIF_PREPARATION) === '1' } catch { return false }
}
export function poserMotifPreparationSession() {
  try { sessionStorage.setItem(CLE_MOTIF_PREPARATION, '1') } catch { /* ignore */ }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [matrix, setMatrix] = useState({})
  const [matrixCount, setMatrixCount] = useState(0)
  const [modulesMaintenance, setModulesMaintenance] = useState({})
  const pret = useRef(false)
  const uid = useRef(null)
  const profileRef = useRef(null)

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const s = data.session
      // Plus de 30 min sans utilisation → tout recommencer (mot de passe + 2FA).
      if (s && !activiteFraiche(s.user.id)) {
        try { sessionStorage.setItem('ha_session_expiree', '1') } catch { /* */ }
        effacerConfiance()
        poserPreuve('')
        poserPreuveWebauthn('')
        await supabase.auth.signOut()
        pret.current = true
        setLoading(false)
        return
      }
      setSession(s)
      if (s) loadProfile(s.user.id)
      else { pret.current = true; setLoading(false) }
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Un rafraîchissement de jeton (onglet en arrière-plan) peut émettre
      // TOKEN_REFRESHED, SIGNED_IN, voire un SIGNED_OUT transitoire : ne jamais
      // démonter l'écran ni envoyer vers /login.
      if (event === 'TOKEN_REFRESHED') {
        if (s) {
          setSession(s)
          if (activiteFraiche(s.user.id)) toucherActivite(s.user.id)
        }
        return
      }
      if (event === 'SIGNED_OUT') {
        effacerConfiance()
        setSession(null)
        setProfile(null)
        profileRef.current = null
        uid.current = null
        pret.current = true
        setMatrix({})
        setMatrixCount(0)
        setModulesMaintenance({})
        setLoading(false)
        return
      }
      if (!s) return
      setSession(s)
      const meme = pret.current && uid.current === s.user.id
      if (meme && event !== 'USER_UPDATED') return
      setTimeout(() => loadProfile(s.user.id), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // Prolongation de la fenêtre 30 min tant que l’app est utilisée.
  useEffect(() => {
    if (!session?.user?.id) return undefined
    const uidActuel = session.user.id
    function prolonger() {
      if (document.visibilityState === 'hidden') return
      if (activiteFraiche(uidActuel)) toucherActivite(uidActuel)
    }
    const id = window.setInterval(prolonger, 60 * 1000)
    document.addEventListener('visibilitychange', prolonger)
    window.addEventListener('focus', prolonger)
    window.addEventListener('pointerdown', prolonger, { passive: true })
    window.addEventListener('keydown', prolonger)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', prolonger)
      window.removeEventListener('focus', prolonger)
      window.removeEventListener('pointerdown', prolonger)
      window.removeEventListener('keydown', prolonger)
    }
  }, [session?.user?.id])

  // Signal de présence pour la vue IT « Connectés » (bêta + prod).
  useEffect(() => {
    if (!session?.user?.id || !profile) return undefined
    return demarrerPresence(() => {
      try { return location.pathname || '/app' } catch { return '/app' }
    })
  }, [session?.user?.id, profile?.id])

  async function loadMatrix() {
    const { data } = await supabase.from('acces_config').select('*')
    const map = {}; (data||[]).forEach(r => { map[`${r.dimension}:${r.sujet}:${r.acces}`] = r.autorise })
    setMatrix(map); setMatrixCount((data||[]).length)
  }

  async function loadModulesMaintenance() {
    const { data } = await supabase.from('app_modules_maintenance').select('module_key,actif,message')
    const map = {}
    ;(data || []).forEach(r => {
      map[r.module_key] = { actif: r.actif !== false, message: r.message || null }
    })
    setModulesMaintenance(map)
  }

  async function loadProfile(userId) {
    const silencieux = pret.current && uid.current === userId && !!profileRef.current
    if (!silencieux) setLoading(true)
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    const appareil = cleAppareil()
    const { data: bloque } = await supabase.rpc('est_acces_bloque', {
      p_user: userId,
      p_appareil: appareil || null,
    })
    if (bloque === true) {
      effacerConfiance()
      setProfile(null)
      profileRef.current = null
      uid.current = null
      pret.current = true
      setLoading(false)
      await supabase.auth.signOut()
      try { sessionStorage.setItem('ha_acces_bloque', '1') } catch { /* */ }
      return
    }
    setProfile(data || null)
    profileRef.current = data || null
    uid.current = userId
    pret.current = true
    setLoading(false)
    loadMatrix()
    loadModulesMaintenance()
  }

  const role = profile?.role || null
  /** Coordinateur informatique (titulaire ou adjoint), hors présidence seule. */
  function estInformatique() {
    if (!role || role === 'partenaire') return false
    if (role === 'admin') return true
    return rolesAsbl().some(r => ['resp_informatique', 'resp_informatique_adjoint'].includes(r))
  }
  function accesTotal() {
    if (ADMINS.includes(role)) return true
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => ['president','vice_president','resp_informatique','resp_informatique_adjoint','administrateur_asbl'].includes(r))
  }
  function peutGererApp() {
    if (!role || role === 'partenaire') return false
    if (ADMINS.includes(role)) return true
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => ['president','vice_president','resp_informatique','resp_informatique_adjoint'].includes(r))
  }
  function can(perm) {
    if (!role) return false
    if (perm === 'admin')       return peutGererApp()
    if (perm === 'medical')     return ADMINS.includes(role) || estMedical()
    if (perm === 'staff')       return STAFF.includes(role)
    if (perm === 'partenaire')  return role === 'partenaire' && profile?.actif !== false
    return STAFF.includes(role)
  }

  function canAccess(feature) {
    if (!role || role === 'partenaire') return false
    if (ADMINS.includes(role) || accesTotal()) return true
    const BASE = ['dashboard','missions','defraiements','disponibilites','evenements']
    if (BASE.includes(feature)) return true
    if (feature === 'souhaits') return peutGererSouhaits() || matriceAutorise(feature)
    if (feature === 'stock' && peutGererStock()) return true
    return matriceAutorise(feature)
  }

  function estMedical() {
    const t = profile?.fiche?.type_benevole
    if (t === 'non_medical') return false
    if (t === 'medical') return true
    return role === 'volontaire_medical'
  }
  function rolesAsbl() { return Array.isArray(profile?.fiche?.roles_asbl) ? profile.fiche.roles_asbl : [] }
  function matriceAutorise(feature) {
    return rolesAsbl().some(r => matrix[`role:${r}:${feature}`] === true)
  }
  function peutBloquerAcces() {
    if (!role || role === 'partenaire') return false
    if (accesTotal() || role === 'coordinateur') return true
    return rolesAsbl().some(r => [
      'president', 'vice_president',
      'resp_informatique', 'resp_informatique_adjoint',
      'recolteur_souhait',
      'coord_transport', 'coord_transport_adjoint',
      'resp_logistique', 'resp_logistique_adjoint',
      'coord_medical', 'coord_medical_adjoint', 'coordinateur_medical',
    ].includes(r))
  }
  function estEquipePreparationSouhait() {
    if (!role || role === 'partenaire') return false
    if (role === 'coordinateur') return true
    return rolesAsbl().some(r => ROLES_EQUIPE_PREPARATION.includes(r))
  }
  /** Préparer / encoder : équipe récolte·coord·log·transport, ou motif de session. */
  function peutPreparerSouhait() {
    return estEquipePreparationSouhait() || aMotifPreparationSession()
  }
  function peutProgrammerSouhait() {
    if (!peutPreparerSouhait()) return false
    if (role === 'coordinateur' || aMotifPreparationSession()) return true
    return rolesAsbl().some(r => [
      'coord_transport', 'coord_transport_adjoint',
      'resp_logistique', 'resp_logistique_adjoint',
      'resp_informatique', 'resp_informatique_adjoint',
    ].includes(r))
  }
  function peutEncoderPatientSouhait() {
    if (!peutPreparerSouhait()) return false
    if (peutProgrammerSouhait()) return true
    return rolesAsbl().includes('recolteur_souhait') || aMotifPreparationSession()
  }
  /** Voir le module (liste) : équipe + rôles élargis / admin. */
  function peutGererSouhaits() {
    if (!role || role === 'partenaire') return false
    if (accesTotal() || role === 'coordinateur' || estEquipePreparationSouhait()) return true
    return rolesAsbl().some(r => ROLES_VOIR_SOUHAITS.includes(r))
  }
  function peutGererFiches() {
    if (accesTotal()) return true
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => ['coord_benevoles','coord_benevoles_adjoint'].includes(r))
  }
  function peutEncoderDisposPourAutrui() {
    return peutEncoderDisposPourAutruiDepuisFiche(role, rolesAsbl())
  }
  function peutVoirToutesDispos() {
    if (!role || role === 'partenaire') return false
    if (peutEncoderDisposPourAutrui()) return true
    if (accesTotal() || role === 'coordinateur') return true
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => [
      'president','vice_president',
      'coord_transport','coord_transport_adjoint',
      'recolteur_souhait',
      'coord_benevoles','coord_benevoles_adjoint',
    ].includes(r))
  }
  /** Alias : encoder le calendrier de quelqu’un d’autre (pas les équipes « soi »). */
  function peutGererDispos() {
    return peutEncoderDisposPourAutrui()
  }
  /** Actualités : présidence, informatique, relations publiques. */
  function peutPublierActualites() {
    if (!role || role === 'partenaire') return false
    if (role === 'admin' || role === 'president') return true
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => [
      'president', 'vice_president',
      'resp_informatique', 'resp_informatique_adjoint',
      'relations_publiques', 'relations_publiques_adjoint',
    ].includes(r))
  }
  /** HTML + vignette : informatique (et admin / président). */
  function peutGererEvenementsInternes() {
    return peutEditerEvenementsInternesDepuisFiche(role, rolesAsbl())
  }
  /** Nombre (et noms) d’inscrits : responsables d’équipe ASBL, plus l’informatique. */
  function peutVoirInscritsEvenements() {
    if (peutGererEvenementsInternes()) return true
    return estResponsableAsblDepuisFiche(role, rolesAsbl())
  }
  function peutGererStock() {
    if (!role || role === 'partenaire') return false
    if (accesTotal() || role === 'coordinateur') return true
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => [
      'president','vice_president',
      'resp_logistique','resp_logistique_adjoint',
    ].includes(r))
  }
  function peutGererDefraiements() {
    if (!role || role === 'partenaire') return false
    if (accesTotal() || role === 'tresorier' || role === 'president') return true
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => ['president', 'vice_president', 'tresorier', 'tresorier_adjoint'].includes(r))
  }
  /**
   * Encoder une note pour un autre volontaire : trésorerie / présidence,
   * plus Yves Jourdain, Carine Carlier et Ludovic Whenham (demande Ludovic).
   */
  function peutEncoderDefraiementsAutrui() {
    if (!role || role === 'partenaire') return false
    if (peutGererDefraiements()) return true
    const id = String(profile?.id || '')
    const ids = new Set([
      'f66320ba-40ec-4175-bf5f-2249c65e4056', // Yves
      'c65277a7-305b-43e5-8e7f-5f8f60088899', // Carine
      '2630edce-7503-424d-80aa-d5c140b7aca1', // Ludovic
    ])
    if (ids.has(id)) return true
    const prenom = String(profile?.prenom || '').trim().toLowerCase()
    const nom = String(profile?.nom || '').trim().toLowerCase()
    const cle = `${prenom} ${nom}`
    return (
      cle === 'yves jourdain'
      || cle === 'carine carlier'
      || cle === 'ludovic whenham'
    )
  }
  /** Photos de fond : responsable informatique et son adjoint. */
  function peutPersonnaliser() {
    return peutGererHelpdesk()
  }
  /** File des tickets / onglets / connectés : équipe informatique (+ admin technique). */
  function peutGererHelpdesk() {
    return estInformatique()
  }
  /** Onglet coupé pour les volontaires (l’IT continue de voir le contenu). */
  function moduleEnMaintenance(key) {
    if (!key) return false
    const row = modulesMaintenance?.[key]
    if (!row) return false
    return row.actif === false
  }
  function messageMaintenance(key) {
    return modulesMaintenance?.[key]?.message || null
  }
  /** Suppression définitive d’une note : équipe informatique (et accès total). */
  function peutSupprimerNoteFrais() {
    if (!role || role === 'partenaire') return false
    if (accesTotal()) return true
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => ['resp_informatique', 'resp_informatique_adjoint'].includes(r))
  }
  function estVolontaireNonMedical() {
    if (peutVoirToutesDispos()) return false
    const t = profile?.fiche?.type_benevole
    if (t === 'medical') return false
    return t === 'non_medical' || role === 'volontaire_non_medical'
  }
  function estRecolteurSouhait() {
    const roles = profile?.fiche?.roles_asbl || []
    return roles.includes('recolteur_souhait')
  }
  /** Journal d’accès / modifications du dossier de préparation (onglet Informatique). */
  function peutVoirJournalAuditSouhait() {
    if (!role || role === 'partenaire') return false
    if (accesTotal() || role === 'admin' || role === 'president') return true
    return rolesAsbl().some(r => [
      'president', 'vice_president',
      'resp_informatique', 'resp_informatique_adjoint',
      'recolteur_souhait',
    ].includes(r))
  }
  /** Chaque membre du staff choisit les alertes qu’il reçoit. */
  function peutReglerNotifications() {
    if (!role || role === 'partenaire') return false
    return true
  }
  /** Président, vice-président, responsable informatique (pas l’adjoint) et récolteurs : archives PIN. */
  function peutOuvrirArchives() {
    if (!role || role === 'partenaire') return false
    if (!profile || profile.actif === false) return false
    const roles = profile?.fiche?.roles_asbl || []
    return roles.some(r => ['president', 'vice_president', 'resp_informatique', 'recolteur_souhait'].includes(r))
  }

  async function signOut() {
    poserPreuve('')
    poserPreuveWebauthn('')
    effacerConfiance()
    await supabase.auth.signOut()
  }

  const value = useMemo(() => ({
    session, user: session?.user || null, profile, role, loading,
    can, canAccess, accesTotal, estInformatique, peutGererApp, estMedical, peutGererSouhaits,
    estEquipePreparationSouhait, peutPreparerSouhait, peutBloquerAcces,
    peutProgrammerSouhait, peutEncoderPatientSouhait,
    peutGererFiches, peutVoirToutesDispos, peutGererDispos, peutEncoderDisposPourAutrui, peutPublierActualites, peutGererEvenementsInternes, peutVoirInscritsEvenements, peutGererStock, peutGererDefraiements, peutEncoderDefraiementsAutrui, peutSupprimerNoteFrais, peutGererHelpdesk, peutPersonnaliser, peutOuvrirArchives, peutReglerNotifications, estVolontaireNonMedical, estRecolteurSouhait, peutVoirJournalAuditSouhait,
    modulesMaintenance, moduleEnMaintenance, messageMaintenance,
    reloadMatrix: loadMatrix, reloadModulesMaintenance: loadModulesMaintenance,
    signOut, reload: () => session && loadProfile(session.user.id),
  }), [session, profile, role, loading, matrix, matrixCount, modulesMaintenance])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}
