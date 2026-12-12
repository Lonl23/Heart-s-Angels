/**
 * Client Supabase fictif — état Camille en localStorage uniquement.
 */
import {
  CAMILLE_ID, CAMILLE_SOUHAIT, CAMILLE_MISSION, MEDICS, DEMO_USER, DEMO_PROFILE,
  VECTEUR_ID, affectationCamille,
} from './camille'
import { fusionMissionDemo, fusionRpcDemo } from '@/modules/souhaits/formationSession'

const CLE = 'ha-demo-soiree-session-camille-v3'
const PLAQUE_DEFAUT = '1-ABC-123'

function lireSession() {
  try {
    return JSON.parse(localStorage.getItem(CLE) || 'null') || baseSession()
  } catch {
    return baseSession()
  }
}

function baseSession() {
  return {
    statut: 'pret',
    etape: 'a_la_base',
    etat: {
      etape: 'a_la_base',
      statut: 'pret',
      checks: {},
      photos: {},
      releves: { km_depart: 12540, essence_depart: 45 },
      plaque: PLAQUE_DEFAUT,
    },
  }
}

function ecrireSession(s) {
  localStorage.setItem(CLE, JSON.stringify(s))
  return s
}

function ok(data) {
  return Promise.resolve({ data, error: null })
}

function missionActuelle() {
  const sess = lireSession()
  return fusionMissionDemo(
    { ...CAMILLE_MISSION, ...(sess.mission_patch || {}) },
    sess.etat,
    VECTEUR_ID,
    DEMO_USER.id,
  )
}

const CONTACTS_EXTRA = []

function souhaitActuel() {
  const sess = lireSession()
  return {
    ...CAMILLE_SOUHAIT,
    statut: sess.statut || 'pret',
    mission: missionActuelle(),
  }
}

function personnelMe() {
  return {
    id: 'pers-demo',
    souhait_id: CAMILLE_ID,
    user_id: DEMO_USER.id,
    role_mission: 'infirmier',
    vecteur_id: VECTEUR_ID,
    profiles: {
      prenom: DEMO_PROFILE.prenom,
      role: DEMO_PROFILE.role,
      fiche: DEMO_PROFILE.fiche,
    },
  }
}

function maMissionPayload() {
  const sess = lireSession()
  const m = missionActuelle()
  const raw = {
    ok: true,
    fictif: true,
    demo_cle: 'formation_detresse',
    statut: sess.statut || 'pret',
    beneficiaire_prenom: 'Camille',
    beneficiaire_nom: 'TEST-Angel',
    description: CAMILLE_SOUHAIT.description,
    date_souhaitee: CAMILLE_SOUHAIT.date_souhaitee,
    date_fin: CAMILLE_SOUHAIT.date_fin,
    dates_possibles: [],
    etape_terrain: sess.etape || 'a_la_base',
    vecteur_statut: sess.etat?.vecteur_statut || null,
    vecteur: {
      id: VECTEUR_ID,
      type_transport: 'Ambulance',
      nom: '',
      plaque: sess.etat?.plaque || PLAQUE_DEFAUT,
      ...(sess.etat?.releves || {}),
    },
    photos: sess.etat?.photos || {},
    check_base: sess.etat?.checks?.base || {},
    check_pec: sess.etat?.checks?.pec || {},
    check_retour_pec: sess.etat?.checks?.retour_pec || {},
    check_retour_base: sess.etat?.checks?.retour_base || {},
    rapport_observations: sess.etat?.observations || '',
    statut_base: sess.etat?.statut_base || '',
    medecin_tel: '+32 499 00 00 01',
    medecin_nom: 'Léa Fictive',
    tel_a_appeler: '+32 499 00 00 01',
    tel_a_appeler_libelle: 'Médecin Léa Fictive',
    mission: m,
  }
  return fusionRpcDemo(raw, sess.etat)
}

function patchEtat(mutator) {
  const sess = lireSession()
  const etat = { ...(sess.etat || {}) }
  mutator(etat, sess)
  return ecrireSession({
    ...sess,
    etape: etat.etape || sess.etape,
    statut: etat.statut || sess.statut,
    etat,
  })
}

function builder(table) {
  const state = { table, filters: {} }

  const api = {
    select() { return api },
    insert(payload) {
      return {
        select: () => ({
          maybeSingle: () => ok(Array.isArray(payload) ? payload[0] : payload),
          single: () => ok(Array.isArray(payload) ? payload[0] : payload),
        }),
        then: (r, j) => ok(payload).then(r, j),
      }
    },
    update(patch) {
      return {
        eq(k, v) {
          if (table === 'souhait_medicaments') {
            const med = MEDICS.find(m => m.id === v)
            if (med) Object.assign(med, patch)
          }
          return {
            select: () => ({ maybeSingle: () => ok(patch) }),
            then: (r, j) => ok(null).then(r, j),
          }
        },
        then: (r, j) => ok(null).then(r, j),
      }
    },
    upsert(payload) {
      return { then: (r, j) => ok(payload).then(r, j) }
    },
    delete() {
      return {
        eq: () => ({ then: (r, j) => ok(null).then(r, j) }),
        then: (r, j) => ok(null).then(r, j),
      }
    },
    eq(k, v) { state.filters[k] = v; return api },
    neq() { return api },
    in() { return api },
    is() { return api },
    order() { return api },
    limit() { return api },
    maybeSingle() { return resolve(true) },
    single() { return resolve(false) },
    then(resolveCb, rejectCb) {
      return resolve(false).then(resolveCb, rejectCb)
    },
  }

  function resolve(maybe) {
    return Promise.resolve().then(() => {
      let data
      if (table === 'souhaits') {
        data = souhaitActuel()
      } else if (table === 'souhait_personnel') {
        if (state.filters.user_id || maybe) data = personnelMe()
        else data = [personnelMe()]
      } else if (table === 'souhait_medicaments') {
        data = MEDICS.filter(m => !state.filters.souhait_id || m.souhait_id === state.filters.souhait_id)
      } else if (table === 'demandes_souhaits') {
        data = []
      } else if (table === 'souhait_contacts_extra') {
        data = CONTACTS_EXTRA.filter(c => !state.filters.souhait_id || c.souhait_id === state.filters.souhait_id)
      } else if (table === 'plaques_vehicules') {
        data = [{ plaque: PLAQUE_DEFAUT, libelle: 'Ambulance démo', schema_carrosserie: 'ford_transit_l2h2' }]
      } else if (table === 'profiles') {
        data = DEMO_PROFILE
      } else {
        data = maybe ? null : []
      }
      if (Array.isArray(data) && maybe) data = data[0] || null
      return { data, error: null }
    })
  }

  return api
}

async function rpc(name, args = {}) {
  if (name === 'mes_affectations') return ok([affectationCamille(lireSession())])
  if (name === 'mes_sessions_formation') {
    const s = lireSession()
    return ok([{ souhait_id: CAMILLE_ID, statut: s.statut, etape: s.etape }])
  }
  if (name === 'lire_session_formation') {
    const s = lireSession()
    return ok({ ok: true, etat: s.etat, statut: s.statut, etape: s.etape })
  }
  if (name === 'ma_mission') return ok(maMissionPayload())
  if (name === 'choisir_mon_vecteur') return ok({ ok: true, vecteur_id: args.p_vecteur || VECTEUR_ID })
  if (name === 'coordonnees_appel') {
    return ok({
      ok: true,
      tel: '+32 499 00 00 01',
      libelle: 'Médecin Léa Fictive',
      medecin_tel: '+32 499 00 00 01',
      medecin_nom: 'Léa Fictive',
    })
  }
  if (name === 'sejour_mission') return ok({ ok: true, lieux: [] })
  if (name === 'recap_mission') {
    const m = missionActuelle()
    return ok({
      ok: true,
      beneficiaire_prenom: 'Camille',
      description: CAMILLE_SOUHAIT.description,
      base: {
        nom: m.base_nom,
        adresse: m.base_adresse,
        rdv: m.rdv_base,
        depart: m.depart_base,
      },
      pec: {
        type: m.pec_type,
        institution: m.pec_institution,
        adresse: m.pec_adresse,
        service: m.pec_service,
        etage: m.pec_etage,
        aile: m.pec_aile,
        chambre: m.pec_chambre,
        heure: m.arrivee_pec,
        depart: m.depart_pec,
        precisions: m.pec_precisions,
      },
      destination: {
        adresse: m.dest_adresse,
        heure: m.arrivee_destination,
        precisions: m.dest_precisions,
      },
      activites: m.activites_sur_place || [],
      lieux: m.lieux || [],
      retour: {
        type: m.retour_type,
        heure: m.retour_heure,
        precisions: m.retour_precisions,
      },
      consignes_equipage: m.consignes_equipage,
      heure_depart: '09:30',
      heure_retour: '16:30',
      fictif: true,
    })
  }
  if (name === 'contacts_mission') {
    return ok({
      ok: true,
      beneficiaire: {
        prenom: 'Camille',
        nom: 'TEST-Angel',
        tel_gsm: '0470 00 00 01',
        tel_fixe: '04 000 00 02',
        email: 'camille.demo@fiction.local',
      },
      contacts: [
        { prenom: 'Sophie', nom: 'TEST-Angel', lien: 'Fille', tel_gsm: '+32 470 00 00 03', email: 'sophie.demo@fiction.local' },
      ],
      institution: { nom: 'MRS Les Tilleuls (TEST FICTIF)', service: 'Unité de revalidation', telephone: '+32 4 000 00 00' },
      coordinateurs: [
        { prenom: 'Nora', nom: 'Démo', telephone: '+32 470 00 00 04', email: 'coord.demo@fiction.local', role_medical: 'coordinateur_medical' },
      ],
      equipe_pluri: [
        { id: 'med1', role: 'medecin', prenom: 'Léa', nom: 'Fictive', tel: '+32 499 00 00 01', type_medecin: 'referent', organisme: 'MRS Les Tilleuls (TEST FICTIF)' },
        { id: 'inf1', role: 'infirmier', prenom: 'Marc', nom: 'Demo', tel: '+32 499 00 00 02', organisme: 'MRS Les Tilleuls (TEST FICTIF)' },
      ],
      equipage: [
        { prenom: 'Demo', nom: 'Soirée', role: 'infirmier', telephone: '+32 470 00 00 99' },
      ],
    })
  }
  if (name === 'set_etape_terrain') {
    patchEtat((etat) => { etat.etape = args.p_etape })
    return ok(maMissionPayload())
  }
  if (name === 'avancer_mission') {
    patchEtat((etat) => {
      etat.statut = args.p_statut
      if (args.p_statut === 'en_cours' && etat.etape === 'a_la_base') {
        /* keep */
      }
      if (args.p_statut === 'terminee_terrain') etat.statut = 'terminee_terrain'
    })
    const s = lireSession()
    ecrireSession({ ...s, statut: args.p_statut || s.statut })
    return ok(maMissionPayload())
  }
  if (name === 'cocher_terrain') {
    patchEtat((etat) => {
      const checks = { ...(etat.checks || {}) }
      const sec = { ...(checks[args.p_section] || {}) }
      sec[args.p_item] = !!args.p_val
      checks[args.p_section] = sec
      etat.checks = checks
    })
    return ok(maMissionPayload())
  }
  if (name === 'set_statut_base') {
    patchEtat((etat) => { etat.statut_base = args.p_statut })
    return ok(maMissionPayload())
  }
  if (name === 'maj_releves_vehicule') {
    patchEtat((etat) => {
      etat.releves = { ...(etat.releves || {}), ...(args.p_patch || {}) }
    })
    return ok({ ok: true })
  }
  if (name === 'patch_mission_cle') {
    const s = lireSession()
    const patch = { ...(s.mission_patch || {}) }
    if (args.p_mode === 'set' || !args.p_mode) patch[args.p_cle] = args.p_valeur
    if (args.p_cle === 'rapport_medical' || args.p_cle === 'rapport_observations') {
      patchEtat((etat) => {
        if (args.p_cle === 'rapport_medical') etat.rapport_medical = args.p_valeur
        if (args.p_cle === 'rapport_observations') etat.observations = args.p_valeur
      })
    }
    ecrireSession({ ...lireSession(), mission_patch: patch })
    return ok({ ok: true, mission: missionActuelle() })
  }
  if (name === 'sauver_photo_terrain' || name === 'sauver_montant_ticket_carburant') {
    return ok({ ok: true })
  }
  if (name === 'notifier_ticket_plein' || name === 'notifier_protocole_detresse') {
    return ok({ ok: true })
  }
  if (name === 'noter_mission') {
    patchEtat((etat) => { etat.observations = args.p_observations })
    return ok({ ok: true })
  }
  if (name === 'recommencer_mission_demo') {
    ecrireSession(baseSession())
    return ok({ ok: true })
  }
  if (name === 'dernier_km_vehicule') return ok({ ok: true, km: 12540 })
  if (name === 'lire_carrosserie_vehicule') {
    // MissionExecution lit data.schema pour activer le SVG (sinon « Photos des 4 côtés »).
    return ok({
      ok: true,
      schema: 'ford_transit_l2h2',
      marks: [
        { id: 'cg-1', vue: 'gauche', zoneId: 'porte-coulissante', zoneLabel: 'Porte coulissante', x: 0.53, y: 0.48 },
        { id: 'av-1', vue: 'avant', zoneId: 'pare-chocs-avant', zoneLabel: 'Pare-chocs avant', x: 0.49, y: 0.73 },
        { id: 'ar-1', vue: 'arriere', zoneId: 'porte-droite-arriere', zoneLabel: 'Porte arrière droite', x: 0.63, y: 0.43 },
      ],
    })
  }
  if (name === 'sauver_carrosserie_vehicule') return ok({ ok: true })
  if (name === 'maj_plaque_vecteur') {
    patchEtat((etat) => { etat.plaque = args.p_plaque })
    return ok({ ok: true })
  }
  if (name === 'stock_conso_souhait') return ok([])
  return ok({ ok: true })
}

export const supabase = {
  from: (table) => builder(table),
  rpc,
  auth: {
    getSession: async () => ({ data: { session: { user: DEMO_USER, access_token: 'demo-local' } }, error: null }),
    refreshSession: async () => ({ data: { session: { user: DEMO_USER, access_token: 'demo-local' } }, error: null }),
    getUser: async () => ({ data: { user: DEMO_USER }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  channel: () => ({
    on() { return this },
    subscribe() { return this },
  }),
  removeChannel() {},
  storage: {
    from: () => ({
      upload: async () => ({ data: { path: 'demo/photo.jpg' }, error: null }),
      createSignedUrl: async (path) => ({ data: { signedUrl: path || '' }, error: null }),
      getPublicUrl: () => ({ data: { publicUrl: '' } }),
      remove: async () => ({ data: null, error: null }),
    }),
  },
}

export default supabase
