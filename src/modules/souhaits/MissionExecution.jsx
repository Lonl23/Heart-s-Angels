import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Btn, F, Sel, inp, fmtAdresse, Loading, Flash, AdresseAffichee, LiensTrajet, LiensGps, Modal } from '@/components/ui'
import {
  STATUT_SUR_PLACE, estSurPlace, itemsChecklistVisibles, itemsChecklistManquants,
  normaliserEtape, etapeParId, idxEtape, etapeSuivante, etapePrecedente,
  estALaBase, NB_ECRANS_TERRAIN, numEcranTerrain,
  marquerHeureEtape, marquerHeurePersonnel, injectionsDetresse,
  medecinPluri, nomPluri, telPluri, telGardePluri, personneDeGarde, lblRolePluri,
  equipePluri, personnePluriRemplie,
  etapeProtocoleDetresse, etapeDuVecteur,
  lieuxAnnexes, prochainsTransports, documentsSejourVisibles, lblTypeLieu,
  parseEtapeActivite,
} from './missionSchema'
import { signedDocSejour } from './sejour'
import { personneEstMedicale, vecteurAEquipageMedical, lblRoleMission } from '@/modules/fiche/ficheSchema'
import { fmtDatesSouhait } from './datesSouhait'
import MedicamentsMAR from './MedicamentsMAR'
import {
  COTES, CoinPhotos, PhotoAnnotator, PhotosCotesVue, TicketPhoto, PleinCarburant,
  JaugeEssence, pleinCarburantOk, uploadMissionPhoto, aDesPhotosCotes,
} from './TerrainPhotos'
import CheckCarrosserie, { aSchemaCarrosserie, CarrosserieVue } from './CheckCarrosserie'
import ScanConso from '@/modules/stock/ScanConso'
import ScanEmport from '@/modules/stock/ScanEmport'
import StupefiantsMission from './StupefiantsMission'
import { stupefiantsMission, nomInfirmierEquipage } from './stupefiantsSchema'
import ConsentementsTerrain, { consentementLibreOk, consentementPhotosOk } from './ConsentementsTerrain'
import { synchroniserProtocoleVersTraitements } from './traitementsMission'
import { PopupDetresse } from './ProtocoleDetresse'
import { BandeauMedecin } from './EquipePluri'
import { fusionMissionDemo, fusionRpcDemo, fusionMedsDemo } from './formationSession'
import RappelAsbl from './RappelAsbl'
import {
  navCibleTerrain, arretsVehicule, arretParKey, peutRetourUrgence,
} from './trajetTerrain'
import { envoyerRapportAutoFinSouhait } from './envoyerRapportAutoFinSouhait'
import { envoyerRapportLogistiqueAutoFinSouhait } from './envoyerRapportLogistiqueAutoFinSouhait'

const fmtDt = v => v ? new Date(v).toLocaleString('fr-BE', { dateStyle:'short', timeStyle:'short' }) : '—'

function etapeDefaut(saved, vecteurStatut) {
  if (vecteurStatut === 'realise' || vecteurStatut === 'terminee_terrain') return 'base_rentre'
  return normaliserEtape(saved)
}

function estAvance(depuis, vers) {
  const a = normaliserEtape(depuis)
  const b = normaliserEtape(vers)
  if (b === 'a_la_base') return false
  if (a === 'a_la_base') return true
  if (a === 'depart_plein') return b !== 'depart_plein'
  return idxEtape(b) > idxEtape(a)
}

export default function MissionExecution({ souhaitId, onBack, onFormationReset }) {
  const { user, profile, accesTotal } = useAuth()
  const [sh, setSh] = useState(null)
  const [m, setM] = useState(null)
  const [rpc, setRpc] = useState(null)
  const [aff, setAff] = useState(null)
  const [equipe, setEquipe] = useState([])
  const [meds, setMeds] = useState([])
  const [loading, setLoading] = useState(true)
  const [saved, setSaved] = useState(false)
  const [err, setErr] = useState(null)
  const [etape, setEtape] = useState('a_la_base')
  const [annot, setAnnot] = useState(null)
  const [appel, setAppel] = useState(null)
  const [detresse, setDetresse] = useState(false)
  const [complet, setComplet] = useState(false)
  const [lieuxSejour, setLieuxSejour] = useState([])
  const [rappel, setRappel] = useState(null)

  function medicalDeCetteMission(me) {
    return personneEstMedicale({
      role_mission: me?.role_mission,
      role: profile?.role,
      fiche: profile?.fiche,
    })
  }

  /** Formation : même accès que l’onglet Rapport médical (staff / médical). */
  function staffFormation(fictifOuDemo) {
    if (!fictifOuDemo) return false
    const role = profile?.role
    return !!(accesTotal?.() || role === 'coordinateur' || role === 'admin' || role === 'president')
  }

  useEffect(() => { load() }, [souhaitId, user?.id, profile?.role, profile?.fiche])
  useEffect(() => { window.scrollTo(0, 0) }, [etape])
  const [kmPrefillDone, setKmPrefillDone] = useState(false)
  // Si consentements déjà OK en préparation : cocher les cases PEC correspondantes.
  useEffect(() => {
    if (loading || locked || etape !== 'pec_sur_place' || !complet) return
    let stop = false
    ;(async () => {
      if (consentementLibreOk(m) && !checks.pec?.Consentement) {
        if (!stop) await toggleCheck('pec', 'Consentement', false)
      }
      if (consentementPhotosOk(m) && !checks.pec?.['Autorisation photos']) {
        if (!stop) await toggleCheck('pec', 'Autorisation photos', false)
      }
    })()
    return () => { stop = true }
  }, [loading, etape, complet, m?.consentement, m?.autorisation_photos, m?.rencontre])

  async function load() {
    if (!user?.id) return
    setLoading(true); setErr(null)
    let { data: me } = await supabase.from('souhait_personnel')
      .select('*').eq('souhait_id', souhaitId).eq('user_id', user.id).maybeSingle()

    const { data: apercu } = await supabase.from('souhaits')
      .select('fictif, mission').eq('id', souhaitId).maybeSingle()
    const jouetteApercu = !!(apercu?.fictif || apercu?.mission?.demo_cle)
    const voirComplet = medicalDeCetteMission(me) || staffFormation(jouetteApercu)
    setComplet(voirComplet)

    if (voirComplet) {
      const [{ data: full, error }, { data: eq }] = await Promise.all([
        supabase.from('souhaits').select('*').eq('id', souhaitId).single(),
        supabase.from('souhait_personnel').select('*, profiles(prenom, nom, role, fiche)').eq('souhait_id', souhaitId),
      ])
      if (error) { setErr(error.message); setLoading(false); return }
      const vs = full?.mission?.vecteurs || []
      if (me && !me.vecteur_id && vs.length === 1) {
        await supabase.rpc('choisir_mon_vecteur', { p_souhait: souhaitId, p_vecteur: vs[0].id })
        me = { ...me, vecteur_id: vs[0].id }
      }
      setAff(me)
      setEquipe(eq || [])
      const vid = me?.vecteur_id || (vs.length === 1 ? vs[0].id : null)
      let mission = full?.mission || {}
      let statutPose = full?.statut
      let vstat = vid ? mission?.vecteur_statuts?.[vid] : null
      let etatFormation = {}
      if (full?.fictif || mission?.demo_cle) {
        const { data: sess } = await supabase.rpc('lire_session_formation', { p_souhait: souhaitId })
        etatFormation = sess?.etat && typeof sess.etat === 'object' ? sess.etat : {}
        mission = fusionMissionDemo(mission, etatFormation, vid, user.id)
        statutPose = etatFormation.statut || 'pret'
        vstat = etatFormation.vecteur_statut || null
      }
      setSh({ ...full, statut: statutPose, mission })
      setM(mission)
      setEtape(etapeDefaut(etapeDuVecteur(mission, vid, vstat), vstat))
      if (voirComplet) {
        const { data: ints } = await supabase.from('souhait_medicaments').select('*').eq('souhait_id', souhaitId)
        let all = ints || []
        const { data: dem } = await supabase.from('demandes_souhaits').select('id').eq('souhait_id', souhaitId).limit(1)
        if (dem?.[0]) {
          const { data: pm } = await supabase.from('souhait_medicaments').select('*').eq('demande_id', dem[0].id)
          all = [...all, ...(pm || [])]
        }
        await synchroniserProtocoleVersTraitements(supabase, souhaitId, mission)
        const { data: ints2 } = await supabase.from('souhait_medicaments').select('*').eq('souhait_id', souhaitId)
        let all2 = ints2 || []
        if (dem?.[0]) {
          const { data: pm2 } = await supabase.from('souhait_medicaments').select('*').eq('demande_id', dem[0].id)
          all2 = [...all2, ...(pm2 || [])]
        }
        const baseMeds = all2.length ? all2 : all
        const jouetteMeds = !!(full?.fictif || mission?.demo_cle)
        setMeds(jouetteMeds ? fusionMedsDemo(baseMeds, etatFormation) : baseMeds)
      }
      const { data: ap } = await supabase.rpc('coordonnees_appel', { p_souhait: souhaitId })
      setAppel(ap?.ok ? ap : null)
    } else {
      setAff(me)
      const { data, error } = await supabase.rpc('ma_mission', { p_souhait: souhaitId })
      if (error || !data?.ok) { setErr(error?.message || 'Mission inaccessible.'); setLoading(false); return }
      if (me && !me.vecteur_id && data.vecteur?.id) {
        await supabase.rpc('choisir_mon_vecteur', { p_souhait: souhaitId, p_vecteur: data.vecteur.id })
        me = { ...me, vecteur_id: data.vecteur.id }
        setAff(me)
      }
      let vue = data
      if (data.fictif || data.demo_cle) {
        const { data: sess } = await supabase.rpc('lire_session_formation', { p_souhait: souhaitId })
        vue = fusionRpcDemo(data, sess?.etat && typeof sess.etat === 'object' ? sess.etat : {})
      }
      setRpc(vue)
      setEquipe([])
      setSh({
        statut: vue.statut,
        beneficiaire_prenom: vue.beneficiaire_prenom,
        description: vue.description,
        date_souhaitee: vue.date_souhaitee,
        date_fin: vue.date_fin,
        dates_possibles: vue.dates_possibles,
        fictif: !!vue.fictif,
        mission: vue.demo_cle ? { demo_cle: vue.demo_cle } : {},
      })
      setAppel({
        tel: vue.tel_a_appeler,
        libelle: vue.tel_a_appeler_libelle,
        ok: !!vue.tel_a_appeler,
        medecin_tel: vue.medecin_tel || '',
        medecin_nom: vue.medecin_nom || '',
      })
      setEtape(etapeDefaut(vue.etape_terrain, vue.vecteur_statut))
    }
    const { data: sej } = await supabase.rpc('sejour_mission', { p_souhait: souhaitId })
    setLieuxSejour(Array.isArray(sej?.lieux) ? sej.lieux : [])
    setLoading(false)
  }

  function flash() { setSaved(true); setTimeout(() => setSaved(false), 1400) }

  async function saveRapportMedical(next) {
    const txt = next?.rapport_medical || ''
    setM(prev => ({ ...(prev || {}), rapport_medical: txt }))
    const { error } = await supabase.rpc('patch_mission_cle', {
      p_souhait: souhaitId, p_cle: 'rapport_medical', p_valeur: txt, p_mode: 'set',
    })
    if (error) setErr(error.message); else flash()
  }

  const vecteursAll = complet ? (m?.vecteurs || []) : (rpc?.vecteurs_dispo || [])
  const vecteurId = aff?.vecteur_id || rpc?.vecteur_id || rpc?.vecteur?.id
    || (vecteursAll.length === 1 ? vecteursAll[0].id : null)
  const vecteur = complet
    ? (m?.vecteurs || []).find(v => v.id === vecteurId)
    : rpc?.vecteur
  const aChoisir = !vecteur && vecteursAll.length > 1
  const choix = vecteursAll
  const photos = complet
    ? (vecteurId ? (m?.terrain_photos?.[vecteurId] || {}) : {})
    : (rpc?.photos || {})

  const crewVecteur = complet
    ? equipe.filter(e => e.vecteur_id === vecteurId)
    : (rpc?.equipage || [])
  const jouette = !!(sh?.fictif || rpc?.fictif || sh?.mission?.demo_cle || rpc?.demo_cle)
  const hasSchemaCarros = aSchemaCarrosserie(vecteur?.plaque)

  // Vrai souhait : préremplir KMs départ avec le dernier km connu de la plaque.
  useEffect(() => {
    if (loading || jouette || kmPrefillDone || !vecteurId || !vecteur?.plaque) return
    const deja = vecteur.kms_depart
    if (deja !== '' && deja != null) { setKmPrefillDone(true); return }
    let cancel = false
    ;(async () => {
      const { data } = await supabase.rpc('dernier_km_vehicule', { p_plaque: vecteur.plaque })
      if (cancel || data?.ok === false || data?.km == null) { setKmPrefillDone(true); return }
      await saveKms({ kms_depart: String(data.km) })
      setKmPrefillDone(true)
    })()
    return () => { cancel = true }
  }, [loading, jouette, kmPrefillDone, vecteurId, vecteur?.plaque, vecteur?.kms_depart])

  const rolesVecteurMedicaux = (vecteur?.roles_requis || []).some(r =>
    r === 'ambulancier' || r === 'infirmier' || r === 'medecin'
  )
  // Véhicule médical si l’équipage l’est, ou si les rôles requis / RPC l’indiquent
  // (sinon la checklist matériel disparaissait des statuts).
  const vecteurMedical = vecteurAEquipageMedical(crewVecteur)
    || rolesVecteurMedicaux
    || !!rpc?.equipage_medical
  const userMedical = medicalDeCetteMission(aff || rpc)
  const clOpts = {
    userMedical,
    vecteurMedical,
    mission: complet
      ? m
      : {
        checklist_extras: rpc?.checklist_extras,
        materiel_requis: rpc?.materiel_requis,
      },
  }
  const vecteurStatut = (vecteurId && m?.vecteur_statuts?.[vecteurId]) || rpc?.vecteur_statut || null
  const vecteursEquipes = new Set(
    complet
      ? equipe.map(e => e.vecteur_id).filter(Boolean)
      : (vecteurId ? [vecteurId] : [])
  )
  if (vecteurId) vecteursEquipes.add(vecteurId)
  const plusieursVecteurs = complet
    ? (m?.vecteurs || []).filter(v => vecteursEquipes.has(v.id)).length > 1
    : (rpc?.nb_vecteurs_equipes || rpc?.nb_vecteurs || 1) > 1

  async function choisirVecteur(id) {
    const { data, error } = await supabase.rpc('choisir_mon_vecteur', { p_souhait: souhaitId, p_vecteur: id })
    if (error || data?.ok === false) { setErr(error?.message || data?.error); return }
    setAff(x => ({ ...(x || {}), vecteur_id: id }))
    await load()
  }

  async function aller(next, opts = {}) {
    let n = normaliserEtape(next)
    const depuis = normaliserEtape(etape)
    const quitteBase = depuis === 'a_la_base' || depuis === 'depart_plein'
    if (!locked && !jouette && depuis === 'a_la_base' && n !== 'a_la_base' && !cotesOk) {
      setErr(hasSchemaCarros
        ? 'Validez le check carrosserie avant de partir.'
        : 'Photographiez les 4 côtés du véhicule avant de partir.')
      return
    }
    if (!locked && quitteBase && (n === 'depart_pec' || (depuis === 'a_la_base' && n !== 'a_la_base' && n !== 'depart_plein')) && !opts.apresTicket) {
      const essenceMaintenant = Number(String(vecteur?.essence_pct ?? '').replace(',', '.'))
      const besoinPlein = Number.isFinite(essenceMaintenant) && essenceMaintenant < 100
      // Formation : on montre la page plein, mais on ne reboucle pas dessus.
      // Photo ticket/pompe seulement si carte essence non utilisée (pleinCarburantOk).
      const rebouclePlein = besoinPlein && !pleinCarburantOk(photos?.ticket_carburant_matin)
        && !(jouette && depuis === 'depart_plein')
      if (rebouclePlein) n = 'depart_plein'
    }
    if (!locked && !jouette && depuis === 'depart_plein' && n !== 'a_la_base' && n !== 'depart_plein' && !cotesOk) {
      setErr(hasSchemaCarros
        ? 'Validez le check carrosserie avant de partir.'
        : 'Photographiez les 4 côtés du véhicule avant de partir.')
      return
    }
    // Consentements : si absents en préparation, bloquer la sortie de la PEC.
    if (!locked && !jouette && depuis === 'pec_sur_place' && estAvance(depuis, n) && complet) {
      const missCons = []
      if (!consentementLibreOk(m)) missCons.push('consentement libre & éclairé')
      if (!consentementPhotosOk(m)) missCons.push('autorisation photos')
      if (missCons.length) {
        setErr(`À la prise en charge : validez / photographiez — ${missCons.join(' et ')}.`)
        return
      }
    }
    if (!locked && jouette && estAvance(depuis, n) && !opts.apresFormation) {
      setRappel({ kind: 'formation', suite: () => aller(n, { ...opts, apresFormation: true }) })
      return
    }
    if (!locked && n === 'depart_retour' && !opts.apresRappel) {
      setRappel({ kind: 'retour', suite: () => aller(n, { ...opts, apresRappel: true }) })
      return
    }
    setEtape(n)
    setErr(null)
    if (locked) return
    const terrainFerme = v => v === 'realise' || v === 'terminee_terrain'
    const doitDemarrer = n !== 'a_la_base'
      && !terrainFerme(vecteurStatut)
      && !terrainFerme(sh?.statut)
    if (doitDemarrer) {
      await avancer('en_cours', n)
      return
    }
    const { data, error } = await supabase.rpc('set_etape_terrain', { p_souhait: souhaitId, p_etape: n })
    if (error || data?.ok === false) { setErr(error?.message || data?.error || 'Étape non enregistrée.'); return }
    setRpc(x => x ? { ...x, etape_terrain: n } : x)
    if (complet) {
      setM(prev => {
        let nextM = { ...(prev || {}), etape_terrain: n }
        if (vecteurId) {
          nextM.vecteur_etapes = { ...(nextM.vecteur_etapes || {}), [vecteurId]: n }
          nextM = marquerHeureEtape(nextM, vecteurId, n)
        }
        return nextM
      })
    }
    flash()
  }

  async function avancer(statut, etapeCible) {
    setErr(null)
    const maintenant = new Date().toISOString()
    const etapeToSave = normaliserEtape(etapeCible || (statut === 'realise' ? 'base_rentre' : etape))
    if (statut === 'realise') setEtape('base_rentre')
    const { data, error } = await supabase.rpc('avancer_mission', { p_souhait: souhaitId, p_statut: statut })
    if (error || data?.ok === false) { setErr(error?.message || data?.error || 'Impossible de changer le statut.'); return }
    await supabase.rpc('set_etape_terrain', { p_souhait: souhaitId, p_etape: etapeToSave })
    const statutPose = data?.statut || statut
    const vecteurPose = data?.vecteur_statut || (statut === 'realise' ? 'terminee_terrain' : statut)
    setSh(x => ({ ...x, statut: statutPose }))
    setRpc(x => x ? { ...x, statut: statutPose, vecteur_statut: vecteurPose, etape_terrain: etapeToSave } : x)
    if (complet) {
      setM(prev => {
        let nextM = { ...(prev || {}) }
        const vs = { ...(nextM.vecteur_statuts || {}) }
        if (vecteurId) {
          vs[vecteurId] = vecteurPose
          nextM.vecteur_statuts = vs
          nextM.vecteur_etapes = { ...(nextM.vecteur_etapes || {}), [vecteurId]: etapeToSave }
          nextM.etape_terrain = etapeToSave
          nextM = marquerHeureEtape(nextM, vecteurId, etapeToSave)
          if (statut === 'realise') {
            nextM.vecteur_clotures = { ...(nextM.vecteur_clotures || {}), [vecteurId]: maintenant }
          }
        }
        if (statut === 'en_cours' && !nextM.demarre_le) nextM.demarre_le = maintenant
        return nextM
      })
    }
    if (statutPose === 'terminee_terrain' || statutPose === 'realise') {
      envoyerRapportAutoFinSouhait(souhaitId).catch(e => {
        console.warn('envoi auto rapport fin souhait', e)
      })
      envoyerRapportLogistiqueAutoFinSouhait(souhaitId).catch(e => {
        console.warn('envoi auto rapport logistique', e)
      })
    }
    flash()
  }

  async function toggleCheck(section, item, cur) {
    const nextVal = !cur
    const key = section === 'base' ? 'check_base' : section === 'retour_base' ? 'check_retour_base' : section === 'pec' ? 'check_pec' : 'check_retour_pec'
    setRpc(x => {
      if (!x) return x
      return { ...x, [key]: { ...(x[key] || {}), [item]: nextVal } }
    })
    if (complet && vecteurId) {
      setM(prev => {
        const next = { ...(prev || {}) }
        const vc = { ...(next.vecteur_checklists || {}) }
        const curV = vc[vecteurId] || {}
        vc[vecteurId] = { ...curV, [section]: { ...(curV[section] || {}), [item]: nextVal } }
        next.vecteur_checklists = vc
        return next
      })
    }
    const { data, error } = await supabase.rpc('cocher_terrain', { p_souhait: souhaitId, p_section: section, p_item: item, p_val: nextVal })
    if (error || data?.ok === false) {
      setRpc(x => {
        if (!x) return x
        return { ...x, [key]: { ...(x[key] || {}), [item]: cur } }
      })
      if (complet && vecteurId) {
        setM(prev => {
          const next = { ...(prev || {}) }
          const vc = { ...(next.vecteur_checklists || {}) }
          const curV = vc[vecteurId] || {}
          vc[vecteurId] = { ...curV, [section]: { ...(curV[section] || {}), [item]: cur } }
          next.vecteur_checklists = vc
          return next
        })
      }
      setErr(error?.message || data?.error || 'Enregistrement impossible.')
    } else flash()
  }

  async function setMonStatutBase(val) {
    setErr(null)
    const prev = aff?.statut_base
    setAff(x => ({ ...(x || {}), statut_base: val }))
    const { data, error } = await supabase.rpc('set_statut_base', { p_souhait: souhaitId, p_statut: val })
    if (error || data?.ok === false) {
      setAff(x => ({ ...(x || {}), statut_base: prev }))
      setErr(error?.message || data?.error || 'Statut non enregistré.')
      return
    }
    setEquipe(list => list.map(e => e.user_id === user.id ? { ...e, statut_base: val } : e))
    setRpc(x => {
      if (!x) return x
      const equipage = (x.equipage || []).map(e => e.user_id === user.id ? { ...e, statut_base: val } : e)
      return { ...x, statut_base: val, equipage }
    })
    if (complet) {
      setM(prevM => {
        let next = { ...(prevM || {}), personnel_statuts: { ...(prevM?.personnel_statuts || {}), [user.id]: val } }
        if (val === STATUT_SUR_PLACE) next = marquerHeurePersonnel(next, user.id)
        return next
      })
    }
    flash()
  }

  async function saveKms(patch) {
    if (!vecteurId) return
    const next = { ...patch }
    if (next.essence_pct != null && next.essence_pct !== '') {
      const n = Number(String(next.essence_pct).replace(',', '.'))
      if (Number.isFinite(n) && n > 100) next.essence_pct = '100'
      if (Number.isFinite(n) && n < 0) next.essence_pct = '0'
    }
    setRpc(x => x?.vecteur ? { ...x, vecteur: { ...x.vecteur, ...next } } : x)
    if (complet) {
      setM(prev => ({
        ...(prev || {}),
        vecteurs: (prev?.vecteurs || []).map(v => v.id === vecteurId ? { ...v, ...next } : v),
      }))
    }
    const { error } = await supabase.rpc('maj_releves_vehicule', { p_souhait: souhaitId, p_patch: next })
    if (error) setErr(error.message); else flash()
  }

  async function choisirCarteEssence(slot) {
    if (!vecteurId) return
    const meta = { carte_essence: true, confirme_le: new Date().toISOString() }
    await persistPhoto(slot, meta, 'set', slot === 'ticket_carburant_matin' ? 'ticket_matin' : 'ticket')
    // Plein fait : réservoir à 100 % (modifiable ensuite si besoin).
    if (slot === 'ticket_carburant_matin') {
      const essenceMaintenant = Number(String(vecteur?.essence_pct ?? '').replace(',', '.'))
      if (!Number.isFinite(essenceMaintenant) || essenceMaintenant < 100) {
        await saveKms({ essence_pct: '100' })
      }
      // Même notif que ticket : refacturation éventuelle (trésorerie / bureau).
      const suite = async () => {
        const { error } = await supabase.rpc('notifier_ticket_plein', { p_souhait: souhaitId })
        if (error) setErr(error.message)
        const partiel = normaliserEtape(etape) === 'depart_plein'
        if (partiel) await aller('depart_pec', { apresTicket: true, apresFormation: true, apresRappel: true })
      }
      if (jouette) setRappel({ kind: 'formation', suite })
      else await suite()
    }
  }

  async function patchMissionClefs(patch) {
    const keys = Object.keys(patch || {})
    for (const cle of keys) {
      const { error, data } = await supabase.rpc('patch_mission_cle', {
        p_souhait: souhaitId, p_cle: cle, p_valeur: patch[cle], p_mode: 'set',
      })
      if (error || data?.ok === false) {
        throw new Error(error?.message || data?.error || `Enregistrement ${cle} impossible.`)
      }
    }
    const nextM = { ...(m || {}), ...patch }
    setM(nextM)
    // Aligner les cases checklist PEC si le document est maintenant valide.
    if (etape === 'pec_sur_place') {
      if (consentementLibreOk(nextM) && !checks.pec?.Consentement) {
        await toggleCheck('pec', 'Consentement', false)
      }
      if (consentementPhotosOk(nextM) && !checks.pec?.['Autorisation photos']) {
        await toggleCheck('pec', 'Autorisation photos', false)
      }
    }
    flash()
  }

  async function resetPleinCarburant(slot) {
    if (!vecteurId) return
    const prev = photos?.[slot]
    try {
      if (prev?.path) await supabase.storage.from('mission-photos').remove([prev.path])
    } catch { /* ignore */ }
    await persistPhoto(slot, null, 'set', slot === 'ticket_carburant_matin' ? 'ticket_matin' : 'ticket')
  }

  async function sauverSnapshotCarrosserie(slot, snap) {
    if (!vecteurId) return
    await persistPhoto(slot, snap, 'set', slot === 'carrosserie_retour' ? 'carrosserie_retour' : 'carrosserie_depart')
  }

  async function persistPhoto(slot, meta, action = 'set', groupe = 'coins') {
    const rpcSlot = (groupe === 'ticket' || groupe === 'ticket_matin' || groupe === 'carrosserie_depart' || groupe === 'carrosserie_retour')
      ? slot
      : (groupe === 'coins_retour' ? ('r_' + slot) : slot)
    const { data, error } = await supabase.rpc('sauver_photo_terrain', {
      p_souhait: souhaitId, p_vecteur: vecteurId, p_slot: rpcSlot, p_meta: meta, p_action: action,
    })
    if (error || data?.ok === false) { setErr(error?.message || data?.error); return }
    setRpc(x => {
      if (!x) return x
      const photos = { ...(x.photos || {}) }
      if (groupe === 'ticket' || groupe === 'ticket_matin' || groupe === 'carrosserie_depart' || groupe === 'carrosserie_retour') {
        photos[slot] = meta
      } else {
        photos[groupe] = { ...(photos[groupe] || {}), [slot]: meta }
      }
      return { ...x, photos }
    })
    if (complet && vecteurId) {
      setM(prev => {
        const next = { ...(prev || {}) }
        const tp = { ...(next.terrain_photos || {}) }
        const cur = { ...(tp[vecteurId] || {}) }
        if (groupe === 'ticket' || groupe === 'ticket_matin' || groupe === 'carrosserie_depart' || groupe === 'carrosserie_retour') {
          cur[slot] = meta
        } else {
          cur[groupe] = { ...(cur[groupe] || {}), [slot]: meta }
        }
        tp[vecteurId] = cur
        next.terrain_photos = tp
        return next
      })
    }
    flash()
  }

  async function captureCoin(slot, file, groupe = 'coins') {
    try {
      const meta = await uploadMissionPhoto(souhaitId, vecteurId, `${groupe}/${slot}`, file)
      await persistPhoto(slot, meta, 'set', groupe)
      setAnnot({ slot, meta, extra: false, groupe })
    } catch (e) { setErr(e.message || 'Photo impossible.') }
  }
  async function removeCoin(slot, groupe = 'coins') {
    const prev = photos?.[groupe]?.[slot]
    try {
      if (prev?.path) await supabase.storage.from('mission-photos').remove([prev.path])
      await persistPhoto(slot, null, 'set', groupe)
    } catch (e) { setErr(e.message || 'Suppression impossible.') }
  }
  async function captureTicket(file, slot = 'ticket_carburant') {
    try {
      const meta = await uploadMissionPhoto(souhaitId, vecteurId, slot, file)
      await persistPhoto(slot, meta, 'set', slot === 'ticket_carburant_matin' ? 'ticket_matin' : 'ticket')
      if (slot === 'ticket_carburant_matin') {
        const essenceMaintenant = Number(String(vecteur?.essence_pct ?? '').replace(',', '.'))
        if (!Number.isFinite(essenceMaintenant) || essenceMaintenant < 100) {
          await saveKms({ essence_pct: '100' })
        }
        const suite = async () => {
          const { error } = await supabase.rpc('notifier_ticket_plein', { p_souhait: souhaitId })
          if (error) setErr(error.message)
          const partiel = normaliserEtape(etape) === 'depart_plein'
          if (partiel) await aller('depart_pec', { apresTicket: true, apresFormation: true, apresRappel: true })
        }
        if (jouette) setRappel({ kind: 'formation', suite })
        else await suite()
      }
    } catch (e) { setErr(e.message || 'Photo impossible.') }
  }
  async function sauverMontantTicket(slot, montant) {
    const { data, error } = await supabase.rpc('sauver_montant_ticket_carburant', {
      p_souhait: souhaitId,
      p_vecteur: vecteurId,
      p_slot: slot,
      p_montant: montant,
      p_plaque: vecteur?.plaque || null,
    })
    if (error || data?.ok === false) {
      setErr(error?.message || data?.error || 'Montant impossible à enregistrer')
      throw error || new Error(data?.error)
    }
    const appliquer = photosActuelles => {
      const prev = photosActuelles?.[slot] || {}
      return { ...photosActuelles, [slot]: { ...prev, montant } }
    }
    setRpc(x => x ? { ...x, photos: appliquer(x.photos || {}) } : x)
    if (complet && vecteurId) {
      setM(prev => {
        const next = { ...(prev || {}) }
        const tp = { ...(next.terrain_photos || {}) }
        tp[vecteurId] = appliquer(tp[vecteurId] || {})
        next.terrain_photos = tp
        return next
      })
    }
  }
  async function ajouterPhotoSupp(file) {
    try {
      const meta = await uploadMissionPhoto(souhaitId, vecteurId, 'photos_supp', file)
      const { data, error } = await supabase.rpc('sauver_photo_terrain', {
        p_souhait: souhaitId, p_vecteur: vecteurId, p_slot: 'photos_supp', p_meta: meta, p_action: 'add',
      })
      if (error || data?.ok === false) { setErr(error?.message || data?.error); return }
      const poser = photosActuelles => ({ ...photosActuelles, photos_supp: [...(photosActuelles.photos_supp || []), meta] })
      setRpc(x => x ? { ...x, photos: poser(x.photos || {}) } : x)
      if (complet && vecteurId) {
        setM(prev => {
          const next = { ...(prev || {}) }
          const tp = { ...(next.terrain_photos || {}) }
          tp[vecteurId] = poser(tp[vecteurId] || {})
          next.terrain_photos = tp
          return next
        })
      }
      flash()
    } catch (e) { setErr(e.message || 'Photo impossible.') }
  }
  async function saveAnnot(nextMeta) {
    await persistPhoto(annot.slot, nextMeta, 'set', annot.groupe || 'coins')
    setAnnot(null)
  }

  async function saveObs(txt) {
    setRpc(x => x ? { ...x, rapport_observations: txt } : x)
    if (complet) setM(prev => ({ ...(prev || {}), rapport_observations: txt }))
    const { error } = await supabase.rpc('noter_mission', { p_souhait: souhaitId, p_observations: txt })
    if (error) setErr(error.message); else flash()
  }

  async function saveMed(med, prises) {
    setMeds(list => list.map(x => x.id === med.id ? { ...x, prises } : x))
    // Fiche test : prises personnelles en session (sinon elles survivent au « Recommencer »).
    if (jouette) {
      const { error, data } = await supabase.rpc('formation_appliquer', {
        p_souhait: souhaitId,
        p_op: 'patch',
        p_a: 'med_prises',
        p_b: 'merge',
        p_meta: { [med.id]: prises },
      })
      if (error || data?.ok === false) {
        setErr(error?.message || data?.error || 'Prises non enregistrées.')
        return
      }
      flash()
      return
    }
    await supabase.from('souhait_medicaments').update({ prises }).eq('id', med.id)
    flash()
  }

  async function ajouterTraitementMission(payload) {
    const { data, error } = await supabase.from('souhait_medicaments').insert({
      souhait_id: souhaitId,
      medicament: payload.medicament,
      dosage: payload.dosage,
      voie: payload.voie,
      type_admin: payload.type_admin || 'si_necessaire',
      horaires: payload.horaires,
      posologie_max: payload.posologie_max,
      notes: payload.notes,
      meta: payload.meta || {},
      prises: {},
    }).select('*').single()
    if (error) throw new Error(error.message)
    setMeds(list => [...list, data])
    flash()
  }

  async function saveStupefiants(next) {
    setM(prev => ({ ...(prev || {}), stupefiants: next }))
    const { error, data } = await supabase.rpc('patch_mission_cle', {
      p_souhait: souhaitId, p_cle: 'stupefiants', p_valeur: next, p_mode: 'set',
    })
    if (error || data?.ok === false) {
      setErr(error?.message || data?.error || 'Registre stupéfiants non enregistré.')
      throw new Error(error?.message || data?.error || 'Enregistrement impossible.')
    }
    flash()
  }

  async function injecterDetresse(inj) {
    const medical = medicalDeCetteMission(aff || rpc)
    if (!medical) { setErr('Injection réservée à l’équipage médical.'); return false }
    if (!etapeProtocoleDetresse(etape)) {
      setErr('Le protocole de détresse n’est disponible qu’entre la prise en charge et le retour base.')
      return false
    }
    const { error, data } = await supabase.rpc('patch_mission_cle', {
      p_souhait: souhaitId, p_cle: 'injections_detresse', p_valeur: inj, p_mode: 'append',
    })
    if (error || data?.ok === false) { setErr(error?.message || data?.error || 'Injection non enregistrée.'); return false }
    const notif = await supabase.rpc('notifier_protocole_detresse', { p_souhait: souhaitId })
    if (notif.error) setErr(notif.error.message)
    setM(prev => ({
      ...(prev || {}),
      injections_detresse: [...injectionsDetresse(prev), inj],
    }))
    flash()
    return true
  }

  const carrosDepartOk = !!(photos?.carrosserie_depart?.confirme)
  const carrosRetourOk = !!(photos?.carrosserie_retour?.confirme)
  const cotesOk = hasSchemaCarros
    ? (carrosDepartOk || jouette)
    : COTES.every(c => photos?.coins?.[c.id]?.path)
  async function terminer(opts = {}) {
    if (jouette && !opts.apresFormation) {
      setRappel({ kind: 'formation', suite: () => terminer({ apresFormation: true }) })
      return
    }
    await avancer('realise', 'base_rentre')
  }

  async function recommencerFormation() {
    setErr(null)
    const { data, error } = await supabase.rpc('recommencer_mission_demo', { p_souhait: souhaitId })
    if (error || data?.ok === false) {
      setErr(error?.message || data?.error || 'Impossible de recommencer la formation.')
      return
    }
    await load()
    // MenuMission garde sinon récit / stups / prises en mémoire React.
    await onFormationReset?.()
  }

  if (loading) return <div style={{ padding:24 }}><Loading /></div>
  if (err && !sh) return <div style={{ padding:24 }}><Flash kind="err">{err}</Flash><Btn kind="soft" onClick={onBack}>← Retour</Btn></div>

  const statut = sh?.statut
  const missionCtx = {
    ...(complet ? (m || {}) : (rpc || {})),
    lieux_annexes: (complet && Array.isArray(m?.lieux_annexes) ? m.lieux_annexes : lieuxSejour),
  }
  const titre = userMedical && complet
    ? `${sh?.beneficiaire_prenom || ''} ${sh?.beneficiaire_nom || ''}`.trim()
    : (sh?.beneficiaire_prenom || 'Mission')
  const itin = complet ? itineraryFromMission(m) : rpc
  const missionNav = complet ? (m || {}) : (rpc || {})
  let nav = null
  let arrets = []
  let actEtape = null
  let arretCourant = null
  let showRetourUrgence = false
  try {
    nav = navCibleTerrain(etape, { ...missionNav, ...missionCtx })
    arrets = arretsVehicule(missionNav)
    actEtape = parseEtapeActivite(etape)
    arretCourant = etape === 'dest_sur_place'
      ? arrets[0]
      : (actEtape ? arretParKey(missionNav, actEtape.activiteId) : null)
    showRetourUrgence = peutRetourUrgence(etape, missionNav)
  } catch (e) {
    console.error('trajet terrain', e)
  }
  const vc = complet ? (m?.vecteur_checklists?.[vecteurId] || {}) : {}
  const cl = m?.checklists || {}
  const checks = {
    base: complet ? (vc.base || {}) : (rpc?.check_base || {}),
    pec: complet ? (vc.pec || cl.pec || {}) : (rpc?.check_pec || {}),
    retour_pec: complet ? (vc.retour_pec || cl.retour_pec || {}) : (rpc?.check_retour_pec || {}),
    retour_base: complet ? (vc.retour_base || {}) : (rpc?.check_retour_base || {}),
  }
  const itemsVis = {
    base: itemsChecklistVisibles('base', clOpts),
    pec: itemsChecklistVisibles('pec', clOpts),
    retour_pec: itemsChecklistVisibles('retour_pec', clOpts),
    retour_base: itemsChecklistVisibles('retour_base', clOpts),
  }
  const pecMedicalACharge = vecteurMedical && !userMedical
  const def = etapeParId(etape, missionCtx)
  const aLaBase = estALaBase(etape)
  let suivant = null
  let precedent = null
  let choixTransports = []
  try {
    suivant = etapeSuivante(etape, missionCtx)
    precedent = etapePrecedente(etape, missionCtx)
    choixTransports = prochainsTransports(etape, missionCtx)
  } catch (e) {
    console.error('parcours terrain', e)
  }
  const docsSejour = documentsSejourVisibles(etape, missionCtx)
  const lieuCourant = def.lieuId ? lieuxAnnexes(missionCtx).find(l => l.id === def.lieuId) : null
  const locked = statut === 'realise' || statut === 'terminee_terrain' || vecteurStatut === 'realise' || vecteurStatut === 'terminee_terrain'
  showRetourUrgence = showRetourUrgence && !locked
  const monStatut = aff?.statut_base || m?.personnel_statuts?.[user?.id] || rpc?.statut_base || ''
  const jeSuisSurPlace = estSurPlace(monStatut)
  const roleAff = aff?.role_mission || rpc?.role_mission
  const ecran = numEcranTerrain(etape)
  const cta = suivant
    ? { l: 'Suivant', hint: suivant.l, go: () => aller(suivant.id), kind: 'start' }
    : { l: plusieursVecteurs ? 'Ce véhicule est rentré' : 'Terminer la mission', hint: null, go: terminer, kind: 'done' }
  const clKey = def.checklist
  const miss = clKey ? itemsChecklistManquants(clKey, checks[clKey], clOpts) : []
  const essenceN = Number(String(vecteur?.essence_pct ?? '').replace(',', '.'))
  const essenceConnue = vecteur && vecteur.essence_pct !== '' && vecteur.essence_pct != null && Number.isFinite(essenceN)
  const besoinPleinMatin = !!(essenceConnue && essenceN < 100)
  // Le choix carte/ticket se fait à la pompe (départ partiel), pas au check véhicule.
  const extrasManquants = []
  if (!jouette && etape === 'depart_plein' && !pleinCarburantOk(photos?.ticket_carburant_matin)) {
    extrasManquants.push('justifier le plein (carte essence ou ticket / pompe)')
  }
  if (!jouette && complet && etape === 'pec_sur_place') {
    if (!consentementLibreOk(m)) extrasManquants.push('consentement libre & éclairé (photo / signature)')
    if (!consentementPhotosOk(m)) extrasManquants.push('autorisation photos')
  }
  const manquantsHint = jouette ? null : ([...miss, ...extrasManquants].join(', ') || null)
  /* Traitements : tant que le patient est à bord (PEC → retour inclus, y compris en route). */
  const showMAR = userMedical && vecteurMedical && complet && !!def.patient
  /* Matériel consommé (conso + O₂) : dès qu’on n’est plus au check véhicule initial. */
  const showScanConso = userMedical && vecteurMedical && !aLaBase
  /* Checklist / emport matériel : aussi pendant le départ partiel plein (sinon elle « disparaît »). */
  const showChecklistDepart = aLaBase || etape === 'depart_plein'
  const showCloture = etape === 'base_rentre'
  /* Stups dans les statuts : uniquement signatures prise/remise (PEC) et retour.
     Les traitements restent dans le rapport médical / MAR. */
  const peutGererStups = complet && (userMedical || (jouette && staffFormation(true))) && (vecteurMedical || jouette)
  const idxCourant = idxEtape(etape)
  const showStups = peutGererStups
    && (etape === 'pec_sur_place' || etape === 'retour_sur_place')
  const stupsSignatures = etape === 'pec_sur_place' ? 'remise'
    : etape === 'retour_sur_place' ? 'retour'
      : false
  // Ajout de stups uniquement sur place PEC (pas au retour).
  const stupsPeutAjouter = stupsSignatures === 'remise'
  const showConsentementsPec = complet && etape === 'pec_sur_place' && !showCloture
  // Toujours l’infirmier affecté au vecteur / souhait — pas l’utilisateur connecté.
  const infirmierEquipageNom = nomInfirmierEquipage(crewVecteur?.length ? crewVecteur : equipe)
    || nomInfirmierEquipage(equipe)
    || nomInfirmierEquipage(rpc?.equipage || [])
  const showRapportMedical = userMedical && vecteurMedical && complet && idxEtape(etape) >= idxEtape('depart_base')
  const showPecNotes = def.checklist === 'pec'
  const showDetresse = userMedical && complet && vecteur && etapeProtocoleDetresse(etape) && !locked
  const photosDepartOk = hasSchemaCarros
    ? !!(photos?.carrosserie_depart?.marks?.length || photos?.carrosserie_depart?.confirme)
    : aDesPhotosCotes(photos?.coins)
  const gardePers = personneDeGarde(complet ? m : null)
  const med = medecinPluri(complet ? m : null)
  const bandeau = gardePers || med
  const medTel = (bandeau ? telGardePluri(bandeau) : '') || telPluri(med) || rpc?.medecin_tel || appel?.medecin_tel || ''
  const medNom = nomPluri(bandeau || med) || rpc?.medecin_nom || appel?.medecin_nom || ''
  const estGarde = !!(gardePers || bandeau?.de_garde || bandeau?.type_medecin === 'garde')

  return (
    <div className="ha-terrain ha-terrain-touch" style={{ width:'100%', boxSizing:'border-box', padding:'12px 14px 110px' }}>
      <div className="ha-terrain-topbar">
        <Btn kind="soft" onClick={onBack}>← Accueil du souhait</Btn>
        <span style={{ fontSize:12.5, color: saved ? '#3B6D11' : 'var(--text-faint)' }}>{saved ? '✓ Enregistré' : ''}</span>
      </div>
      {userMedical && (
        <BandeauMedecin
          tel={medTel}
          nom={medNom}
          garde={estGarde}
          roleLibelle={bandeau ? lblRolePluri(bandeau.role) : ''}
        />
      )}

      {vecteur && (
        <>
          <div className="ha-wizard-top">
            <div className="ha-wizard-count">{ecran} / {NB_ECRANS_TERRAIN}</div>
            <div className="ha-wizard-progress" aria-hidden="true">
              <span style={{ width: `${(ecran / NB_ECRANS_TERRAIN) * 100}%` }} />
            </div>
          </div>
          <h1 className="ha-wizard-title">{aLaBase ? 'Sur place' : def.l}</h1>
          <p className="ha-wizard-sub">
            {titre || 'Mission'}
            {roleAff ? ` · ${lblRoleMission(roleAff) || roleAff}` : ''}
            {sh && fmtDatesSouhait(sh) !== 'Date à définir' ? ` · ${fmtDatesSouhait(sh)}` : ''}
            {vecteur?.nom ? ` · ${vecteur.nom}` : ''}
          </p>
          {nav && <NavMission nav={nav} />}
          {showRetourUrgence && (
            <button
              type="button"
              className="ha-terrain-urgence"
              onClick={() => {
                if (!confirm('Passer directement au retour prise en charge (sauter le reste des destinations) ?')) return
                aller('depart_retour')
              }}
            >
              Retour d’urgence → prise en charge
            </button>
          )}
          {appel?.tel && (
            <p style={{ fontSize: 14.5, margin: '2px 0 10px' }}>
              <a href={`tel:${String(appel.tel).replace(/\s/g, '')}`} style={{ color: '#A32D2D', fontWeight: 800, textDecoration: 'none' }}>📞 {appel.tel}</a>
              {appel.libelle && <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}> · {appel.libelle}</span>}
            </p>
          )}
          <RappelAsbl />
          {showDetresse && (
            <button type="button" className="ha-detresse-btn" onClick={() => setDetresse(true)}>
              Protocole de détresse
            </button>
          )}
        </>
      )}
      {!vecteur && (
        <>
          <h1 style={{ fontSize:'1.45rem', color:'var(--heading)', margin:'4px 0 8px' }}>{titre || 'Mission'}</h1>
        </>
      )}
      {jouette && (
        <Flash>
          Souhait de formation, uniquement pour votre compte : votre progression n’est pas partagée avec les autres. Sur ce souhait, certains éléments ne sont pas obligatoires pour passer à l’étape suivante. Sur un vrai souhait, ils devront être remplis.
        </Flash>
      )}
      {err && <Flash kind="err">{err}</Flash>}

      {aChoisir && (
        <Section titre="Quel véhicule prenez-vous ?">
          <p style={{ fontSize:13.5, color:'var(--text-muted)', marginTop:0 }}>Vous ne cochez que le véhicule de votre équipage.</p>
          <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
            {choix.map(v => (
              <button key={v.id} type="button" className="ha-check-btn" onClick={()=>choisirVecteur(v.id)}>
                <span>{v.nom || 'Vecteur'}{v.plaque ? ` · ${v.plaque}` : ''}{v.type_transport ? ` · ${v.type_transport}` : ''}</span>
              </button>
            ))}
          </div>
        </Section>
      )}

      {!aChoisir && !vecteur && !jouette && (
        <Flash kind="warn">Aucun véhicule ne vous est affecté. Demandez à la coordination de vous placer sur un vecteur.</Flash>
      )}

      {vecteur && (
        <>
          {aLaBase && (
            <>
              <Section titre="Vous">
                <button
                  type="button"
                  disabled={locked}
                  className={'ha-check-btn' + (jeSuisSurPlace ? ' is-on' : '')}
                  onClick={() => setMonStatutBase(jeSuisSurPlace ? null : STATUT_SUR_PLACE)}
                >
                  <span className="ha-check-mark">{jeSuisSurPlace ? '✓' : ''}</span>
                  <span>Sur place</span>
                </button>
                {crewVecteur.length > 0 && (
                  <div style={{ fontSize:13, color:'var(--text-muted)', marginTop:12, lineHeight:1.5 }}>
                    {crewVecteur.map(e => {
                      const ici = estSurPlace(e.statut_base || m?.personnel_statuts?.[e.user_id])
                      const nom = e.profiles?.prenom || e.prenom || 'Volontaire'
                      return `${nom}${ici ? ' · sur place' : ''}`
                    }).join('  ·  ')}
                  </div>
                )}
              </Section>
              <Section titre="Véhicule">
                <div style={{ fontSize:14, color:'var(--text)', marginBottom:10 }}>
                  {[vecteur.nom, vecteur.type_transport, vecteur.plaque].filter(Boolean).join(' · ') || 'Véhicule de votre équipage'}
                </div>
                <PlaqueTerrain
                  souhaitId={souhaitId}
                  vecteurId={vecteurId}
                  vecteur={vecteur}
                  locked={locked}
                  onErr={setErr}
                  onOk={patch => {
                    setRpc(x => x?.vecteur ? { ...x, vecteur: { ...x.vecteur, ...patch } } : x)
                    if (complet) {
                      setM(prev => ({
                        ...(prev || {}),
                        vecteurs: (prev?.vecteurs || []).map(v => v.id === vecteurId ? { ...v, ...patch } : v),
                      }))
                    }
                  }}
                />
                <Itineraire d={itin} only="base" sansGps />
              </Section>
              <Section titre={hasSchemaCarros ? 'Check carrosserie' : 'Photos des 4 côtés'}>
                {hasSchemaCarros ? (
                  <CheckCarrosserie
                    plaque={vecteur.plaque}
                    souhaitId={souhaitId}
                    vecteurId={vecteurId}
                    snapshot={photos.carrosserie_depart}
                    onSnapshot={snap => sauverSnapshotCarrosserie('carrosserie_depart', snap)}
                    disabled={locked || !vecteurId}
                    moment="depart"
                    optionnel={jouette}
                  />
                ) : (
                  <CoinPhotos coins={photos.coins || {}} onCapture={(slot, f)=>captureCoin(slot, f, 'coins')} onAnnotate={(slot, meta)=>setAnnot({ slot, meta, extra:false, groupe:'coins' })} onDelete={slot=>removeCoin(slot, 'coins')} disabled={locked || !vecteurId} />
                )}
                {!cotesOk && !hasSchemaCarros && (
                  <div style={{ fontSize:13, color: jouette ? 'var(--text-muted)' : '#BA7517', marginTop:8 }}>
                    {jouette
                      ? 'Sur un vrai souhait : photographier les 4 côtés avant de partir. Ici vous pouvez passer, mais il faudra le faire.'
                      : 'Les 4 côtés avant de partir.'}
                  </div>
                )}
                {hasSchemaCarros && !carrosDepartOk && !jouette && (
                  <div style={{ fontSize:13, color:'#BA7517', marginTop:8 }}>
                    Validez le contrôle carrosserie (croix sur les dégâts, ou « aucun nouveau dégât ») avant de partir.
                  </div>
                )}
                <PhotosLibres photos={photos.photos_supp || []} onAdd={ajouterPhotoSupp} disabled={locked || !vecteurId} />
              </Section>
              {docsSejour.length > 0 && (
                <Section titre="Documents (hôtel, parking…)">
                  <ListeDocsSejour docs={docsSejour} onErr={setErr} />
                </Section>
              )}
            </>
          )}

          {showChecklistDepart && (
            <Section titre={vecteurMedical ? 'Checklist matériel / départ' : 'Kilomètres et essence'}>
              {etape === 'depart_plein' && (
                <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0, lineHeight: 1.45 }}>
                  Checklist toujours disponible pendant le plein — O₂, sacs et cases à cocher.
                </p>
              )}
              {userMedical && vecteurMedical && (
                <ScanEmport souhaitId={souhaitId} locked={locked} onFlash={flash} onErr={setErr}
                  checksBase={checks.base} onToggleLibre={(it,on)=>toggleCheck('base', it, on)} optionnel={jouette} />
              )}
              {itemsVis.base.length > 0 && (
                <CheckBlock items={itemsVis.base} etat={checks.base} onToggle={(it,on)=>toggleCheck('base', it, on)} />
              )}
              {vecteurMedical && itemsVis.base.length === 0 && !userMedical && (
                <p style={{ fontSize: 13.5, color: 'var(--text-muted)', margin: '0 0 8px' }}>
                  Checklist matériel : à charge du médical de ce véhicule.
                </p>
              )}
              {aLaBase && (
                <>
                  <div style={{ display:'flex', gap:10, flexWrap:'wrap', alignItems:'flex-end' }}>
                    <MiniNum l="KMs départ" v={vecteur.kms_depart} set={val=>saveKms({ kms_depart: val })} />
                  </div>
                  <div style={{ marginTop: 14 }}>
                    <JaugeEssence
                      value={vecteur.essence_pct}
                      onChange={val => saveKms({ essence_pct: val })}
                      disabled={locked || !vecteurId}
                      label="Essence"
                    />
                  </div>
                  {essenceConnue && besoinPleinMatin && (
                    <p style={{ fontSize: 13.5, color: '#BA7517', margin: '10px 0 0', lineHeight: 1.45, fontWeight: 600 }}>
                      {jouette
                        ? `Formation : ${essenceN} % — l’écran suivant simule le plein à la pompe (carte ou ticket).`
                        : `Réservoir à ${essenceN} % — au suivant : départ partiel pour faire le plein (carte ou ticket à la pompe).`}
                    </p>
                  )}
                  {essenceConnue && !besoinPleinMatin && (
                    <p style={{ fontSize: 13.5, color: '#3B6D11', margin: '10px 0 0' }}>
                      Réservoir à {essenceN} % — pas de plein du matin.
                    </p>
                  )}
                  {!essenceConnue && (
                    <p style={{ fontSize: 13.5, color: 'var(--text-muted)', margin: '10px 0 0' }}>
                      Indiquez le niveau d’essence sur la jauge (check véhicule).
                    </p>
                  )}
                </>
              )}
            </Section>
          )}

          {showMAR && (
            <MedicamentsMAR
              meds={meds}
              onSavePrises={saveMed}
              peutAjouter={!locked}
              onAjouterTraitement={ajouterTraitementMission}
              medecinsSuggestions={(equipePluri(complet ? m : null) || [])
                .filter(r => r.role === 'medecin' && personnePluriRemplie(r))
                .map(r => ({ v: nomPluri(r), l: nomPluri(r) }))
                .filter(x => x.l)}
              stups={stupefiantsMission(m || rpc)}
              onSaveStups={saveStupefiants}
            />
          )}
          {showStups && (
            <Section titre={stupsSignatures === 'retour' ? 'Stupéfiants — signature retour' : 'Stupéfiants — signature prise / remise'}>
              <StupefiantsMission
                mode="all"
                value={stupefiantsMission(m || rpc)}
                onSave={saveStupefiants}
                locked={locked}
                optionnel={jouette}
                souhait={sh}
                signaturesActives={stupsSignatures}
                peutAjouter={stupsPeutAjouter}
                infirmierEquipageNom={infirmierEquipageNom}
              />
            </Section>
          )}
          {showScanConso && (
            <Section titre="Consommables et O₂ utilisés">
              <ScanConso souhaitId={souhaitId} locked={locked} onFlash={flash} onErr={setErr} optionnel={jouette} />
            </Section>
          )}

          {/* Rappel compact en mission (pas le plan 4 vues — réservé base / remise). */}
          {!aLaBase && !showCloture && hasSchemaCarros && (photos.carrosserie_depart?.marks?.length > 0) && (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', margin: '8px 0 0', lineHeight: 1.45 }}>
              Carrosserie départ : {photos.carrosserie_depart.marks.length} zone{photos.carrosserie_depart.marks.length > 1 ? 's' : ''} endommagée{photos.carrosserie_depart.marks.length > 1 ? 's' : ''} (détail à la remise).
            </div>
          )}
          {!aLaBase && !showCloture && !hasSchemaCarros && photosDepartOk && (
            <Section titre="Photos véhicule — dégâts (départ)">
              <PhotosCotesVue coins={photos.coins || {}} />
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6 }}>
                Les marques de dégâts restent sur la photo, à chaque étape et après la mission.
              </div>
            </Section>
          )}

          {etape === 'depart_plein' && (
            <Section titre="Départ partiel — aller faire le plein">
              <p style={{ fontSize: 15, fontWeight: 800, color: '#BA7517', marginTop: 0, lineHeight: 1.45 }}>
                {jouette
                  ? 'Formation : à la pompe — choisissez carte essence (pas de photo) ou ticket / pompe. Le niveau passe à 100 % après justification.'
                  : `À la pompe (réservoir indiqué ${essenceConnue ? `${essenceN} %` : 'incomplet'}). Choisissez comment le plein est payé : carte essence, ou ticket / pompe si la carte n’a pas été utilisée.`}
              </p>
              <PleinCarburant
                meta={photos.ticket_carburant_matin}
                onCapture={f => captureTicket(f, 'ticket_carburant_matin')}
                onMontant={n => sauverMontantTicket('ticket_carburant_matin', n)}
                onChoisirCarte={() => choisirCarteEssence('ticket_carburant_matin')}
                onReset={() => resetPleinCarburant('ticket_carburant_matin')}
                disabled={locked || !vecteurId}
                formation={jouette}
                hintTicket="Ticket de caisse ou photo de la pompe (si problème de ticket). Indiquez le montant pour la flotte."
                label="Ticket / pompe"
              />
              {pleinCarburantOk(photos.ticket_carburant_matin) && (
                <p style={{ fontSize: 13.5, color: '#3B6D11', marginTop: 12, fontWeight: 600 }}>
                  Plein justifié — essence portée à 100 %. Vous pouvez continuer.
                </p>
              )}
              {jouette && (
                <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 12 }}>
                  Vous n’êtes pas bloqués ici : utilisez « Suivant » pour continuer la formation.
                </p>
              )}
            </Section>
          )}

          {!aLaBase && !showCloture && (
            <>
              {vecteur.nom && (
                <div style={{ fontSize:13, color:'var(--text-muted)', margin:'8px 0 0' }}>{vecteur.nom}{vecteur.plaque ? ` · ${vecteur.plaque}` : ''}</div>
              )}
              <Section titre={def.itin === 'pec' ? 'Prise en charge' : def.itin === 'destination' ? 'Destination' : def.itin === 'retour' ? 'Retour' : def.itin === 'annexe' ? (lieuCourant?.nom || lblTypeLieu(def.typeLieu) || 'Lieu') : 'Base'}>
                {def.itin === 'annexe'
                  ? <LieuAnnexeBloc lieu={lieuCourant} />
                  : <Itineraire d={itin} only={def.itin} sansGps />}
                {(etape === 'dest_sur_place' || actEtape?.phase === 'sur_place') && (
                  <ActivitesSurPlace arret={arretCourant} />
                )}
              </Section>
              {docsSejour.length > 0 && !showCloture && (
                <Section titre="Documents (hôtel, parking…)">
                  <ListeDocsSejour docs={docsSejour} onErr={setErr} />
                </Section>
              )}
              {choixTransports.length > 0 && !showCloture && !locked && (
                <Section titre="Où allez-vous ?">
                  <p style={{ fontSize:13.5, color:'var(--text-muted)', marginTop:0 }}>
                    Choisissez le prochain déplacement : destination, hôtel, restaurant, retour du patient…
                  </p>
                  <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                    {choixTransports.map(o => (
                      <button key={o.id} type="button" className="ha-check-btn" onClick={() => aller(o.id)}>
                        <span>
                          {o.l}
                          {o.hint ? <span style={{ display:'block', fontSize:12.5, color:'var(--text-muted)', fontWeight:500 }}>{o.hint}</span> : null}
                        </span>
                      </button>
                    ))}
                  </div>
                </Section>
              )}
              {def.checklist === 'pec' && itemsVis.pec.length > 0 && (
                <Section titre="À cocher">
                  <CheckBlock items={itemsVis.pec} etat={checks.pec} onToggle={(it,on)=>toggleCheck('pec', it, on)} />
                </Section>
              )}
              {showConsentementsPec && (
                <Section titre="Consentements">
                  <ConsentementsTerrain
                    m={m || {}}
                    souhaitId={souhaitId}
                    souhait={sh}
                    locked={locked}
                    optionnel={jouette}
                    onPatch={patchMissionClefs}
                  />
                </Section>
              )}
              {showPecNotes && pecMedicalACharge && (
                <p style={{ fontSize:13.5, color:'var(--text-muted)', margin:'12px 0 0' }}>Checklist patient : à charge du médical de ce véhicule.</p>
              )}
              {def.checklist === 'retour_pec' && itemsVis.retour_pec.length > 0 && (
                <Section titre={vecteurMedical && userMedical ? 'Checklist retour patient' : 'À cocher'}>
                  <CheckBlock items={itemsVis.retour_pec} etat={checks.retour_pec} onToggle={(it,on)=>toggleCheck('retour_pec', it, on)} />
                </Section>
              )}
              {def.checklist === 'retour_pec' && pecMedicalACharge && itemsVis.retour_pec.length === 0 && (
                <p style={{ fontSize:13.5, color:'var(--text-muted)', margin:'12px 0 0' }}>Retour patient : à charge du médical de ce véhicule.</p>
              )}
              {showRapportMedical && <RapportMedical m={m} onSave={saveRapportMedical} />}
            </>
          )}

          {showCloture && (
            <>
              {photosDepartOk && (
                <Section titre={hasSchemaCarros ? 'Carrosserie départ — à conserver' : 'Photos départ — dégâts à conserver'}>
                  {hasSchemaCarros
                    ? <CarrosserieVue plaque={vecteur?.plaque} marks={photos.carrosserie_depart?.marks || []} />
                    : <PhotosCotesVue coins={photos.coins || {}} />}
                </Section>
              )}
              <Section titre={hasSchemaCarros ? 'Check carrosserie — remise' : 'Photos des 4 côtés — remise'}>
                {hasSchemaCarros ? (
                  <CheckCarrosserie
                    plaque={vecteur?.plaque}
                    souhaitId={souhaitId}
                    vecteurId={vecteurId}
                    snapshot={photos.carrosserie_retour}
                    onSnapshot={snap => sauverSnapshotCarrosserie('carrosserie_retour', snap)}
                    disabled={locked || !vecteurId}
                    moment="retour"
                    optionnel={jouette}
                  />
                ) : (
                  <CoinPhotos
                    coins={photos.coins_retour || {}}
                    hint={jouette
                      ? 'Sur un vrai souhait : 4 côtés à la remise, avec les dégâts. Ici ce n’est pas obligatoire.'
                      : 'Photographiez à nouveau les 4 côtés. Marquez tout dégât apparu pendant la mission.'}
                    onCapture={(slot, f)=>captureCoin(slot, f, 'coins_retour')}
                    onAnnotate={(slot, meta)=>setAnnot({ slot, meta, extra:false, groupe:'coins_retour' })}
                    onDelete={slot=>removeCoin(slot, 'coins_retour')}
                    disabled={locked || !vecteurId}
                  />
                )}
                <PhotosLibres photos={photos.photos_supp || []} onAdd={ajouterPhotoSupp} disabled={locked || !vecteurId} />
              </Section>
              <Section titre="Plein du retour (si effectué)">
                <PleinCarburant
                  meta={photos.ticket_carburant}
                  onCapture={f => captureTicket(f, 'ticket_carburant')}
                  onMontant={n => sauverMontantTicket('ticket_carburant', n)}
                  onChoisirCarte={() => choisirCarteEssence('ticket_carburant')}
                  onReset={() => resetPleinCarburant('ticket_carburant')}
                  disabled={locked || !vecteurId}
                  formation={jouette}
                  hintTicket={jouette
                    ? 'Sur un vrai souhait : ticket ou photo pompe si carte non utilisée. Ici ce n’est pas obligatoire.'
                    : 'Si carte essence non utilisée : photographiez le ticket (ou la pompe) et indiquez le montant.'}
                  label="Ticket / pompe retour"
                />
              </Section>
              <Section titre={itemsVis.retour_base.length ? 'Checklist retour base' : 'Kilomètres retour'}>
                {itemsVis.retour_base.length > 0 && (
                  <CheckBlock items={itemsVis.retour_base} etat={checks.retour_base} onToggle={(it,on)=>toggleCheck('retour_base', it, on)} />
                )}
                <MiniNum l="KMs retour" v={vecteur.kms_retour} set={val=>saveKms({ kms_retour: val })} />
              </Section>
              {showRapportMedical && <RapportMedical m={m} onSave={saveRapportMedical} />}
              <RapportLogistique value={complet ? (m?.rapport_observations || '') : (rpc?.rapport_observations || '')} onSave={saveObs} />
            </>
          )}
        </>
      )}

      {!userMedical && vecteur && <div style={{ fontSize:12, color:'var(--text-faint)', marginTop:12 }}>Aucune information médicale n'est accessible depuis cette vue.</div>}

      {vecteur && !locked && statut !== 'realise' && (choixTransports.length > 0 || cta) && (
        <div className="ha-terrain-bar">
          {manquantsHint && choixTransports.length === 0 && (
            <div style={{ fontSize:12.5, color:'#BA7517', marginBottom:8, textAlign:'center' }}>
              Encore à cocher : {manquantsHint}.
            </div>
          )}
          {choixTransports.length > 0 ? (
            precedent ? (
              <div className="ha-wizard-actions">
                <button type="button" className="ha-terrain-cta back" onClick={() => aller(precedent.id)}>Retour</button>
              </div>
            ) : null
          ) : (
            <div className="ha-wizard-actions">
              {precedent && (
                <button type="button" className="ha-terrain-cta back" onClick={() => aller(precedent.id)}>Retour</button>
              )}
              <button type="button" className={'ha-terrain-cta ' + cta.kind} onClick={cta.go}>
                {cta.l}
                {cta.hint ? <span className="ha-cta-hint">{cta.hint}</span> : null}
              </button>
            </div>
          )}
        </div>
      )}
      {!jouette && statut === 'terminee_terrain' && (
        <div className="ha-terrain-bar">
          <div style={{ fontWeight:700, color:'#0F6E56', textAlign:'center', padding:'10px', lineHeight:1.45 }}>
            Mission terminée sur le terrain. Elle n’est pas clôturée : le staff la clôture dans le module Souhaits.
          </div>
        </div>
      )}
      {!jouette && vecteurStatut === 'terminee_terrain' && statut !== 'terminee_terrain' && statut !== 'realise' && (
        <div className="ha-terrain-bar">
          <div style={{ fontWeight:700, color:'#0F6E56', textAlign:'center', padding:'10px', lineHeight:1.45 }}>
            Ce véhicule est rentré. La mission reste ouverte tant que les autres équipages ne sont pas rentrés. Le staff clôturera ensuite dans le module Souhaits.
          </div>
        </div>
      )}
      {jouette && locked && (
        <div className="ha-terrain-bar">
          <div style={{ fontSize:13, color:'var(--text-2)', textAlign:'center', marginBottom:8, lineHeight:1.45 }}>
            Formation terminée sur le terrain, pour votre compte seulement. Vous pouvez la recommencer.
          </div>
          <div className="ha-wizard-actions">
            <button type="button" className="ha-terrain-cta start" onClick={recommencerFormation}>
              Recommencer la formation
            </button>
          </div>
        </div>
      )}
      {!jouette && vecteurStatut === 'realise' && statut !== 'realise' && statut !== 'terminee_terrain' && (
        <div className="ha-terrain-bar">
          <div style={{ fontWeight:700, color:'#3B6D11', textAlign:'center', padding:'10px' }}>
            Ce véhicule est rentré — d’autres équipages sont encore en mission.
          </div>
        </div>
      )}
      {!jouette && statut === 'realise' && <div className="ha-terrain-bar"><div style={{ fontWeight:700, color:'#3B6D11', textAlign:'center', padding:'10px' }}>Mission clôturée</div></div>}

      {annot && <PhotoAnnotator meta={annot.meta} onSave={saveAnnot} onClose={()=>setAnnot(null)} />}
      {rappel && (
        <Modal
          title={rappel.kind === 'retour' ? 'Retour vers l’institution' : 'Souhait de formation'}
          onClose={() => setRappel(null)}
          footer={(
            <>
              <Btn kind="soft" onClick={() => setRappel(null)}>Annuler</Btn>
              <Btn onClick={() => { const suite = rappel.suite; setRappel(null); suite() }}>J’ai compris</Btn>
            </>
          )}
        >
          {rappel.kind === 'formation' && (
            <p style={{ fontWeight: 800, marginTop: 0, lineHeight: 1.45 }}>
              Sur ce souhait de formation, certains éléments ne sont pas obligatoires pour passer à l’étape suivante. Sur un vrai souhait, ils devront être remplis.
            </p>
          )}
          {rappel.kind === 'retour' && (
            <>
              <p style={{ fontWeight: 800, marginTop: 0, lineHeight: 1.45 }}>
                Contactez l’institution et donnez une heure estimée de retour à l’institution.
              </p>
              <RappelAsbl />
            </>
          )}
        </Modal>
      )}
      {detresse && showDetresse && (
        <PopupDetresse
          m={complet ? m : {}}
          locked={locked}
          profile={profile}
          onInjecter={injecterDetresse}
          onClose={() => setDetresse(false)}
        />
      )}
    </div>
  )
}

function PhotosLibres({ photos, onAdd, disabled }) {
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>Photos supplémentaires</div>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '0 0 8px' }}>Facultatives pendant le check du véhicule.</p>
      {(photos || []).length > 0 && (
        <div style={{ fontSize: 13, marginBottom: 8 }}>{photos.length} photo{photos.length > 1 ? 's' : ''} ajoutée{photos.length > 1 ? 's' : ''}.</div>
      )}
      {!disabled && (
        <label className="ha-check-btn" style={{ display: 'inline-flex', cursor: 'pointer' }}>
          Ajouter une photo
          <input type="file" accept="image/*" capture="environment" hidden onChange={e => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) onAdd(f)
          }} />
        </label>
      )}
    </div>
  )
}

function PlaqueTerrain({ souhaitId, vecteurId, vecteur, locked, onErr, onOk }) {
  const plaque = vecteur?.plaque || ''
  const plaquePrevue = vecteur?.plaque_prevue || plaque || ''
  const [plaques, setPlaques] = useState([])
  const [saisie, setSaisie] = useState(plaque || '')
  const [confirm, setConfirm] = useState(null) // { plaque }
  const [motif, setMotif] = useState('')
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { setSaisie(plaque || '') }, [plaque])
  useEffect(() => {
    supabase.from('plaques_vehicules').select('plaque,libelle').eq('actif', true).order('plaque')
      .then(({ data }) => setPlaques(data || []))
  }, [])
  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview)
  }, [photoPreview])

  function demanderOuAppliquer(next) {
    const cible = String(next || '').trim()
    if (!cible) return
    const actuelle = String(plaque || '').trim()
    // Plaque déjà prévue / encodée → justification + photo obligatoires.
    if (actuelle && cible.toLowerCase() !== actuelle.toLowerCase()) {
      setConfirm({ plaque: cible })
      setMotif('')
      setPhotoFile(null)
      if (photoPreview) URL.revokeObjectURL(photoPreview)
      setPhotoPreview(null)
      return
    }
    enregistrer(cible, null, null)
  }

  async function enregistrer(next, motifTxt, photoMeta) {
    setBusy(true)
    onErr?.(null)
    try {
      const args = {
        p_souhait: souhaitId,
        p_vecteur: vecteurId,
        p_plaque: next,
      }
      if (motifTxt) args.p_motif = motifTxt
      if (photoMeta) args.p_photo = photoMeta
      const { data, error } = await supabase.rpc('maj_plaque_vecteur', args)
      if (error || data?.ok === false) {
        onErr?.(error?.message || data?.error || 'Plaque non enregistrée')
        return false
      }
      onOk?.({
        plaque: next,
        plaque_prevue: data?.plaque_prevue || plaquePrevue || next,
        ...(motifTxt ? {
          plaque_changement_motif: motifTxt,
          plaque_changement_photo: photoMeta,
          plaque_changement_at: new Date().toISOString(),
        } : {}),
      })
      setSaisie(next)
      setConfirm(null)
      return true
    } finally {
      setBusy(false)
    }
  }

  async function validerChangement() {
    const cible = confirm?.plaque || ''
    if (!cible) return
    if ((motif || '').trim().length < 5) {
      onErr?.('Indiquez pourquoi vous changez la plaque (au moins 5 caractères).')
      return
    }
    if (!photoFile) {
      onErr?.('Ajoutez une photo expliquant le changement de plaque.')
      return
    }
    setBusy(true)
    try {
      const meta = await uploadMissionPhoto(souhaitId, vecteurId, 'changement-plaque', photoFile)
      const ok = await enregistrer(cible, motif.trim(), meta)
      if (ok && photoPreview) URL.revokeObjectURL(photoPreview)
    } catch (e) {
      onErr?.(e.message || 'Envoi de la photo impossible.')
    } finally {
      setBusy(false)
    }
  }

  const connue = plaques.some(p => p.plaque === saisie)
  const aChange = plaquePrevue && plaque && plaquePrevue.toLowerCase() !== plaque.toLowerCase()

  return (
    <div style={{ marginBottom: 10 }}>
      {plaquePrevue && (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 6 }}>
          Plaque prévue : <strong style={{ color: 'var(--text)' }}>{plaquePrevue}</strong>
          {aChange ? ` · en service : ${plaque}` : ''}
        </div>
      )}
      {vecteur?.plaque_changement_motif && (
        <div style={{
          fontSize: 12.5, color: '#8A5A00', background: '#FFF6E8',
          border: '1px solid #E8C48A', borderRadius: 8, padding: '6px 8px', marginBottom: 8,
        }}>
          Changement justifié : {vecteur.plaque_changement_motif}
        </div>
      )}
      <Sel
        label="Plaque"
        value={connue ? saisie : (saisie ? '__nouvelle__' : '')}
        set={v => {
          if (locked) return
          if (v && v !== '__nouvelle__') {
            setSaisie(v)
            demanderOuAppliquer(v)
          } else {
            setSaisie('')
          }
        }}
        disabled={locked}
        options={[
          { v: '', l: '—' },
          ...plaques.map(p => ({ v: p.plaque, l: p.libelle ? `${p.plaque} · ${p.libelle}` : p.plaque })),
          { v: '__nouvelle__', l: 'Nouvelle' },
        ]}
      />
      {!connue && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}><F label="Nouvelle plaque" value={saisie} set={setSaisie} readOnly={locked} /></div>
          {!locked && (
            <Btn kind="soft" onClick={() => demanderOuAppliquer(saisie)} disabled={busy} style={{ marginBottom: 10 }}>
              Enregistrer
            </Btn>
          )}
        </div>
      )}

      {confirm && (
        <Modal
          title="Changement de plaque"
          onClose={() => { if (!busy) setConfirm(null) }}
          footer={
            <>
              <Btn onClick={validerChangement} disabled={busy}>{busy ? '…' : 'Confirmer le changement'}</Btn>
              <Btn kind="soft" onClick={() => setConfirm(null)} disabled={busy}>Annuler</Btn>
            </>
          }
        >
          <p style={{ fontSize: 14, margin: '0 0 12px', lineHeight: 1.45 }}>
            La plaque <strong>{plaque || plaquePrevue}</strong> était déjà prévue.
            Pour passer à <strong>{confirm.plaque}</strong>, indiquez le motif et ajoutez une photo qui explique le changement
            (ex. véhicule en panne, réservation, dégât…).
          </p>
          <F
            label="Pourquoi changez-vous de plaque ?"
            value={motif}
            set={setMotif}
            placeholder="Ex. : véhicule prévu en panne à la base…"
            required
          />
          <label style={{ display: 'block', marginBottom: 10 }}>
            <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
              Photo justificative *
            </span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              disabled={busy}
              onChange={e => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                if (photoPreview) URL.revokeObjectURL(photoPreview)
                setPhotoFile(f)
                setPhotoPreview(URL.createObjectURL(f))
              }}
            />
          </label>
          {photoPreview && (
            <img
              src={photoPreview}
              alt="Aperçu justification"
              style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--border)' }}
            />
          )}
        </Modal>
      )}
    </div>
  )
}

function itineraryFromMission(m) {
  if (!m) return {}
  const pecAdr = m.pec_type === 'Domicile du patient' ? m.patient_adresse : m.pec_adresse
  return {
    base: { nom: m.base_nom, adresse: m.base_adresse, rdv: m.rdv_base, depart: m.depart_base },
    pec: { type: m.pec_type, institution: m.pec_institution, adresse: pecAdr, service: m.pec_service, etage: m.pec_etage, aile: m.pec_aile, chambre: m.pec_chambre, heure: m.arrivee_pec, depart: m.depart_pec, precisions: m.pec_precisions },
    destination: { adresse: m.dest_adresse, precisions: m.dest_precisions, heure: m.arrivee_destination },
    activites: Array.isArray(m.activites_sur_place) ? m.activites_sur_place : [],
    retour: { type: m.retour_type, heure: m.retour_heure, precisions: m.retour_precisions },
    consignes_equipage: m.consignes_equipage,
  }
}

function fmtHeureNav(v) {
  if (!v) return ''
  const s = String(v)
  if (/^\d{1,2}:\d{2}/.test(s)) return s.slice(0, 5)
  const full = fmtDt(s)
  return full === '—' ? s.slice(0, 16) : full
}

function NavMission({ nav }) {
  if (!nav?.titre) return null
  const adr = nav.adresse
  const txt = fmtAdresse(adr)
  const depuisTxt = fmtAdresse(nav.depuis)
  return (
    <div className="ha-nav-mission">
      <div className="ha-nav-mission-kicker">Navigation</div>
      <div className="ha-nav-mission-title">{nav.titre}</div>
      {nav.sousTitre ? <div className="ha-nav-mission-sub">{nav.sousTitre}</div> : null}
      {txt ? <div className="ha-nav-mission-addr">{txt}</div> : (
        <div className="ha-nav-mission-sub">Adresse non renseignée</div>
      )}
      {nav.heure ? <div className="ha-nav-mission-meta">⏰ {fmtHeureNav(nav.heure)}</div> : null}
      {nav.telephone ? (
        <a className="ha-nav-mission-tel" href={`tel:${String(nav.telephone).replace(/\s/g, '')}`}>📞 {nav.telephone}</a>
      ) : null}
      {depuisTxt && txt ? (
        <LiensTrajet
          boutons={false}
          etapes={[
            { label: nav.depuisLabel || 'Départ', adresse: nav.depuis },
            { label: nav.titre.replace(/^Vers\s+/i, '').replace(/^Ensuite\s*:\s*/i, '') || 'Arrivée', adresse: adr },
          ]}
        />
      ) : null}
      {txt ? (
        <div className="ha-nav-mission-actions">
          <LiensGps adresse={adr} />
        </div>
      ) : null}
    </div>
  )
}

function ActivitesSurPlace({ arret }) {
  const acts = arret?.activitesSurPlace || []
  if (!acts.length && !arret) return null
  return (
    <div className="ha-activites-place">
      <div className="ha-activites-place-titre">Sur place — activités</div>
      {!acts.length ? (
        <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
          Pas d’autre activité sur place (même adresse). Les déplacements véhicule apparaissent dans « Où allez-vous ? ».
        </div>
      ) : acts.map(a => (
        <div key={a.id || a.nom} className="ha-activite-row">
          <div className="ha-activite-nom">{a.nom || 'Activité'}</div>
          <div className="ha-activite-meta">
            {a.heure ? <span>⏰ {(a.heure || '').slice(0, 5)}</span> : null}
            {a.telephone ? (
              <a href={`tel:${String(a.telephone).replace(/\s/g, '')}`}>📞 {a.telephone}</a>
            ) : null}
          </div>
          {a.notes ? <div className="ha-activite-notes">{a.notes}</div> : null}
        </div>
      ))}
    </div>
  )
}

function Itineraire({ d, compact, only, sansGps }) {
  if (!d) return <div style={{ fontSize:13.5, color:'var(--text-muted)' }}>Trajet non renseigné.</div>
  const show = k => !only || only === k
  const liens = !sansGps
  const acts = Array.isArray(d.activites) ? d.activites : []
  const derniereAct = acts.length ? acts[acts.length - 1] : null
  const depuisRetour = derniereAct?.adresse || d.destination?.adresse || d.pec?.adresse
  const labelRetour = derniereAct?.nom || (fmtAdresse(d.destination?.adresse) ? 'Destination' : 'Prise en charge')
  return (
    <div style={{ display:'flex', flexDirection:'column', gap: compact ? 8 : 12 }}>
      {show('base') && <Bloc titre="Base">
        <Ligne k="Base" v={d.base?.nom} />
        {fmtAdresse(d.base?.adresse) ? <Ligne k="Adresse" v={<AdresseAffichee value={d.base.adresse} liens={liens} />} /> : null}
        <Ligne k="Rendez-vous" v={fmtDt(d.base?.rdv)} />
        <Ligne k="Départ" v={fmtDt(d.base?.depart)} />
        {d.consignes_equipage && <Ligne k="Consignes" v={d.consignes_equipage} />}
        <LiensTrajet
          boutons={!sansGps}
          etapes={[
            { label: 'Base', adresse: d.base?.adresse },
            { label: 'Prise en charge', adresse: d.pec?.adresse },
          ]}
        />
      </Bloc>}
      {show('pec') && <Bloc titre="Détails prise en charge">
        <Ligne k="Lieu" v={d.pec?.type} />
        {d.pec?.institution && <Ligne k="Institution" v={d.pec.institution} />}
        {fmtAdresse(d.pec?.adresse) ? <Ligne k="Adresse" v={<AdresseAffichee value={d.pec.adresse} liens={liens} />} /> : null}
        {(d.pec?.service || d.pec?.etage || d.pec?.aile || d.pec?.chambre) &&
          <Ligne k="Localisation" v={[d.pec?.service && `Service ${d.pec.service}`, d.pec?.etage && `Étage ${d.pec.etage}`, d.pec?.aile && `Aile ${d.pec.aile}`, d.pec?.chambre && `Ch. ${d.pec.chambre}`].filter(Boolean).join(' · ')} />}
        <Ligne k="Heure souhaitée" v={fmtDt(d.pec?.heure)} />
        <Ligne k="Départ souhaité" v={fmtDt(d.pec?.depart)} />
        {d.pec?.precisions && <Ligne k="Précisions" v={d.pec.precisions} />}
        <LiensTrajet
          boutons={!sansGps}
          etapes={[
            { label: 'Base', adresse: d.base?.adresse },
            { label: 'Prise en charge', adresse: d.pec?.adresse },
          ]}
        />
      </Bloc>}
      {show('destination') && <Bloc titre="Détails destination">
        {fmtAdresse(d.destination?.adresse) ? <Ligne k="Adresse" v={<AdresseAffichee value={d.destination.adresse} liens={liens} />} /> : null}
        {d.destination?.precisions && <Ligne k="Précisions" v={d.destination.precisions} />}
        <Ligne k="Heure souhaitée" v={fmtDt(d.destination?.heure)} />
        <LiensTrajet
          boutons={!sansGps}
          etapes={[
            { label: 'Prise en charge', adresse: d.pec?.adresse },
            { label: 'Destination', adresse: d.destination?.adresse },
          ]}
        />
      </Bloc>}
      {show('retour') && <Bloc titre="Détails retour">
        <Ligne k="Type" v={d.retour?.type} />
        {d.retour?.heure && <Ligne k="Heure attendue" v={fmtDt(d.retour.heure)} />}
        {d.retour?.precisions && <Ligne k="Précisions" v={d.retour.precisions} />}
        <LiensTrajet
          boutons={!sansGps}
          etapes={[
            { label: labelRetour, adresse: depuisRetour },
            { label: 'Prise en charge', adresse: d.pec?.adresse },
            { label: 'Base', adresse: d.base?.adresse },
          ]}
        />
      </Bloc>}
    </div>
  )
}

function CheckBlock({ items, etat, onToggle }) {
  if (!items?.length) return null
  const faits = items.filter(it => etat?.[it]).length
  return (
    <div style={{ marginBottom:14 }}>
      <div style={{ textAlign:'right', fontSize:12.5, fontWeight:700, color:'var(--text-muted)', marginBottom:8 }}>{faits}/{items.length}</div>
      <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
        {items.map(it => {
          const on = !!etat?.[it]
          return (
            <button key={it} type="button" onClick={()=>onToggle(it, on)} className={'ha-check-btn' + (on ? ' is-on' : '')}>
              <span className="ha-check-mark">{on ? '✓' : ''}</span>
              <span>{it}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function RapportMedical({ m, onSave }) {
  const [txt, setTxt] = useState(m?.rapport_medical || '')
  useEffect(() => { setTxt(m?.rapport_medical || '') }, [m?.rapport_medical])
  return (
    <Section titre="Comment s’est passée la journée">
      <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 8px' }}>
        Récit de la mission, pas la pathologie du dossier.
      </p>
      <textarea value={txt} onChange={e=>setTxt(e.target.value)} onBlur={()=>onSave({ ...m, rapport_medical: txt })}
        rows={5} style={{ ...inp, resize:'vertical' }} placeholder="Ex. : belle journée, repas en famille, traitements donnés… Ne recopiez pas la pathologie." />
    </Section>
  )
}

function RapportLogistique({ value, onSave }) {
  const [txt, setTxt] = useState(value || '')
  useEffect(() => { setTxt(value || '') }, [value])
  return (
    <Section titre="Notes logistiques">
      <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 8px' }}>
        Incidents véhicule / matériel. Le rapport logistique complet (km, checklists, conso, O₂, dégâts, essence)
        se consulte dans le dossier → Rapport → onglet « Rapport logistique ».
      </p>
      <textarea value={txt} onChange={e=>setTxt(e.target.value)} onBlur={()=>onSave(txt)}
        rows={3} style={{ ...inp, resize:'vertical' }} placeholder="Véhicule, matériel, incidents logistiques…" />
    </Section>
  )
}

function LieuAnnexeBloc({ lieu }) {
  if (!lieu) return <div style={{ fontSize:13.5, color:'var(--text-muted)' }}>Lieu non renseigné.</div>
  return (
    <div>
      <Ligne k="Type" v={lblTypeLieu(lieu.type)} />
      <Ligne k="Nom" v={lieu.nom} />
      {fmtAdresse(lieu.adresse) ? <Ligne k="Adresse" v={<AdresseAffichee value={lieu.adresse} />} /> : null}
      {lieu.notes && <Ligne k="Notes" v={lieu.notes} />}
    </div>
  )
}

function ListeDocsSejour({ docs, onErr }) {
  async function ouvrir(d) {
    try {
      const url = await signedDocSejour(d.path)
      if (url) window.open(url, '_blank', 'noopener,noreferrer')
      else onErr?.('Document inaccessible.')
    } catch (e) {
      onErr?.(e.message || 'Document inaccessible.')
    }
  }
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
      {docs.map(d => (
        <button key={d.id || d.path} type="button" className="ha-check-btn" onClick={() => ouvrir(d)}>
          <span>{d.nom || 'Document'}{d.lieuNom ? ` · ${d.lieuNom}` : ''}</span>
        </button>
      ))}
    </div>
  )
}

function Section({ titre, children }) {
  return (
    <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:16, padding:'16px 16px 18px', marginTop:14 }}>
      <div style={{ fontSize:'1.05rem', fontWeight:700, color:'var(--heading)', marginBottom:12 }}>{titre}</div>
      {children}
    </div>
  )
}
function Bloc({ titre, children }) {
  return (
    <div>
      <div style={{ fontSize:12, fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:.4, marginBottom:6 }}>{titre}</div>
      {children}
    </div>
  )
}
function Ligne({ k, v }) {
  if (!v || v === '—') return null
  return <div style={{ marginBottom:6 }}><div style={{ fontSize:12, color:'var(--text-muted)' }}>{k}</div><div style={{ fontSize:15, color:'var(--text)', lineHeight:1.4 }}>{v}</div></div>
}
function MiniNum({ l, v, set, max }) {
  return (
    <div>
      <label style={{ display:'block', fontSize:12, color:'var(--text-muted)', marginBottom:4 }}>{l}</label>
      <input type="number" inputMode="decimal" value={v??''} max={max}
        onChange={e=>{
          let val = e.target.value
          if (max != null && val !== '') {
            const n = Number(String(val).replace(',', '.'))
            if (Number.isFinite(n) && n > max) val = String(max)
          }
          set(val)
        }}
        style={{ ...inp, width:120, minHeight:44, fontSize:16 }} />
    </div>
  )
}

