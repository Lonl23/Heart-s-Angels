import { useEffect, useMemo, useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Card, Btn, F, Sel, PhoneF, lbl, AddressFields } from '@/components/ui'
import config from '@/app.config'
import { QUALIFS, ROLES_COMPTE, SPECIALISATIONS_INF, lblRoleCompte, qualifsPourType, qualificationsAvecSelection, qualificationsCompatibles, EQUIPES_ASBL, aRoleAsblParticulier, equipeAsblOuverteParDefaut, libellesRolesAsblPropres, rangsDeLequipe, rolesAsblPourEnregistrement, rolesAsblSpecifiques } from './ficheSchema'
import {
  lignesCompetence, compterCompetences, manquesProfil, lignesActivites, lignesSouhaits,
  fusionParticipations, dansPeriode, compterBilanActivite, anneesBilan, separerBilan,
  libelleStatutSouhaitBilan,
  fmtDate, fmtHeures, ouvrirLivret, telechargerLivret, civiliteLibelle,
} from './bilanFiche'
import { prefsDepuisFiche, typesNotifPourProfil } from '@/lib/notifications'
import {
  COMPETENCES_DEFAUT,
  chargerCompetencesReferentiel,
  competenceParCle,
  labelNumeroCompetence,
} from '@/lib/competencesReferentiel'
import { FormPinFiche } from '@/components/PinArchive'
import { FormPinSiteProdFiche } from '@/components/PinSiteProd'
import { ReglageDeuxFacteurs } from '@/components/DeuxFacteurs'
import {
  anneeCivile, cotisationsNormalisees, estMembreEffectif, upsertCotisation,
  appartenanceVide, appartenanceNormalisee, appliquerStatutMembre, appliquerCotisationAg,
  pillStatutMembre, autorisationsEffectives,
  STATUTS_SITUATION, DOC_AUTORISATION_PHOTOS, DOC_AUTORISATION_DIFFUSION,
  dotationVide, dotationNormalisee, vetementVide, badgeInstitutionVide,
  TYPES_VETEMENT, TAILLES_STD, lblTypeVetement,
  taillesVides, taillesNormalisees,
  SERVICES_ADHESION, servicesAdhesionVides, servicesAdhesionNormalises,
  adresseDetailVide, adresseDetailNormalisee, adresseLigne,
  formatRegistreNational,
} from './adhesionFiche'
import {
  chargerCommandesVetements,
  chargerCatalogueVetements,
  creerCommandeVetement,
  formCommandeDepuisCatalogue,
  optionsArticlesCommande,
  optionsTaillePourParent,
  fmtEuro,
  pillStatut,
  lblStatutCommandeVetement,
  parentsVetements,
} from '@/modules/rh/commandesVetements'
import { ouvrirPaiementBancontact } from '@/modules/rh/paiementVetement'

const vide = {
  date_naissance:'', lieu_naissance:'', adresse:'', adresse_detail: adresseDetailVide(),
  date_engagement:'', civilite:'', registre_national:'', email_perso:'',
  telephone:'', iban:'', type_benevole:'', notes_rh:'',
  administrateur: false, fonction_administrative: '',
  services: servicesAdhesionVides(),
  autorisation_photos: false, autorisation_diffusion_interne: false,
  qualifications:[], roles_asbl:[],
  permis:{ B:false, C:false, E:false, selection_medicale:false, selection_validite:'' },
  ambulancier:{ visa_atnup:'', badge_112:'', atnup_validite:'', badge_112_validite:'' },
  infirmier:{ visa:'', visa_validite:'', specialisations:[] },
  medecin:{ urgentiste:false },
  contacts_urgence:[],
  cotisations: [],
  appartenance: appartenanceVide(),
  tailles: taillesVides(),
  dotation: dotationVide(),
  notif_prefs: prefsDepuisFiche(null),
}

function ficheDepuisProfil(dataFiche) {
  const src = dataFiche || {}
  const permisCharge = { ...vide.permis, ...(src.permis || {}) }
  const adresse_detail = adresseDetailNormalisee(src.adresse_detail, src.adresse)
  return {
    ...vide,
    ...src,
    permis: permisCharge,
    ambulancier: { ...vide.ambulancier, ...(src.ambulancier || {}) },
    infirmier: { ...vide.infirmier, ...(src.infirmier || {}) },
    medecin: { ...vide.medecin, ...(src.medecin || {}) },
    documents: Array.isArray(src.documents) ? src.documents : [],
    qualifications: qualificationsAvecSelection(src.qualifications || [], permisCharge),
    roles_asbl: src.roles_asbl || [],
    contacts_urgence: src.contacts_urgence || [],
    cotisations: cotisationsNormalisees(src.cotisations),
    appartenance: appartenanceNormalisee(src.appartenance, src.cotisations),
    tailles: taillesNormalisees(src.tailles, src.dotation),
    dotation: dotationNormalisee(src.dotation),
    adresse_detail,
    adresse: adresseLigne(adresse_detail) || src.adresse || '',
    registre_national: formatRegistreNational(src.registre_national || ''),
    services: servicesAdhesionNormalises(src.services),
    administrateur: !!src.administrateur,
    ...autorisationsEffectives({
      ...src,
      autorisation_photos: !!src.autorisation_photos,
      autorisation_diffusion_interne: !!src.autorisation_diffusion_interne,
      documents: Array.isArray(src.documents) ? src.documents : [],
    }),
    notif_prefs: prefsDepuisFiche(src),
  }
}

export default function FicheVolontaire({ userId, onBack }) {
  const {
    user, profile: moi, role: monRole, reload, peutGererFiches, peutOuvrirArchives,
    peutReglerNotifications, peutGererHelpdesk, peutGererApp,
  } = useAuth()
  const peutAlignerTypeRole = peutGererFiches()
  const uid = userId || user?.id
  const gestionQualif = peutGererFiches()   // type + qualifications
  const gestionRoles = peutGererFiches()    // rôles ASBL : accès total ou coord. bénévoles
  const peutChangerRoleCompte = ['admin', 'president'].includes(monRole)
  const peutReglerAccesBeta = !!(peutGererHelpdesk?.() || peutGererApp?.())
  const maFiche = uid === user?.id
  // Sans accès aux autres fiches : seulement ses coordonnées. Le reste est au staff.
  const seulementCoordonnees = maFiche && !gestionQualif
  const pinEligible = maFiche && peutOuvrirArchives()
  const pinSiteEligible = maFiche && peutGererHelpdesk?.()
  const prefsNotif = maFiche && peutReglerNotifications()
  const [prof, setProf] = useState(null)
  const [f, setF] = useState(vide)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  const [savingBeta, setSavingBeta] = useState(false)
  const [savingDefraiementsAutrui, setSavingDefraiementsAutrui] = useState(false)
  const [aPin, setAPin] = useState(false)
  const [pinMsg, setPinMsg] = useState(null)
  const [savingPin, setSavingPin] = useState(false)
  const [aPinSite, setAPinSite] = useState(false)
  const [pinSiteMsg, setPinSiteMsg] = useState(null)
  const [savingPinSite, setSavingPinSite] = useState(false)
  const [roleParticulier, setRoleParticulier] = useState(false)
  const [equipeOuverte, setEquipeOuverte] = useState(null)
  const [onglet, setOnglet] = useState('info')
  const [panneau, setPanneau] = useState('profil')
  const [voirManques, setVoirManques] = useState(false)
  const [parts, setParts] = useState([])
  const [periode, setPeriode] = useState('passe')
  const [qAct, setQAct] = useState('')
  const [refCompetences, setRefCompetences] = useState(COMPETENCES_DEFAUT)
  const rolesAvantNon = useRef([])
  const fileRef = useRef()
  const typesNotifVisibles = useMemo(
    () => typesNotifPourProfil({
      role: monRole || prof?.role,
      rolesAsbl: f.roles_asbl,
    }),
    [monRole, prof?.role, f.roles_asbl],
  )

  async function uploadPhoto(e) {
    const file = e.target.files?.[0]; if (!file) return
    if (file.size > 5 * 1024 * 1024) { setMsg({ t:'Photo trop lourde (max 5 Mo).', ok:false }); return }
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
    const path = `${uid}/photo.${ext}`
    const up = await supabase.storage.from('avatars').upload(path, file, { upsert:true, cacheControl:'3600' })
    if (up.error) { setMsg({ t:'Photo : ' + up.error.message, ok:false }); return }
    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    const url = data.publicUrl + '?t=' + Date.now()
    const nf = { ...f, photo_url:url }
    setF(nf)
    await supabase.from('profiles').update({ fiche: nf }).eq('id', uid)
    setMsg({ t:'Photo mise à jour.', ok:true }); setTimeout(()=>setMsg(null), 2500)
    if (!userId) reload()
  }

  useEffect(() => { (async () => {
    const { data } = await supabase.from('profiles').select('id,prenom,nom,email,role,fiche,acces_beta,peut_encoder_defraiements_autrui').eq('id', uid).single()
    setProf(data)
    const ficheChargee = ficheDepuisProfil(data?.fiche)
    setF(ficheChargee)
    setRoleParticulier(aRoleAsblParticulier(ficheChargee.roles_asbl))
    setEquipeOuverte(equipeAsblOuverteParDefaut(ficheChargee.roles_asbl))
    if (uid === user?.id) {
      const { data: pin } = await supabase.rpc('mon_pin_archive_defini')
      setAPin(!!pin)
      const { data: pinSite } = await supabase.rpc('mon_pin_site_prod_defini')
      setAPinSite(!!pinSite)
    }
  })() }, [uid, user?.id])

  useEffect(() => {
    let stop = false
    chargerCompetencesReferentiel().then(rows => {
      if (!stop) setRefCompetences(rows)
    })
    return () => { stop = true }
  }, [])

  useEffect(() => {
    if (!uid) return
    let stop = false
    ;(async () => {
      // RPC : inclut les souhaits archivés (réalisés / non réalisés) masqués par la RLS.
      const { data, error } = await supabase.rpc('ha_fiche_bilan_activite', { p_user_id: uid })
      if (stop) return
      if (!error && data?.ok) {
        setParts(fusionParticipations(
          lignesActivites(data.activites || []),
          lignesSouhaits(data.souhaits || []),
        ))
        return
      }
      // Repli si l’RPC n’est pas encore déployée.
      const ins = await supabase.from('activites_secours_inscrits').select('activite_id').eq('user_id', uid)
      const ids = [...new Set((ins.data || []).map(x => x.activite_id).filter(Boolean))]
      const acts = ids.length
        ? await supabase.from('activites_secours').select('id,titre,type,lieu,debut,fin').in('id', ids)
        : { data: [] }
      const pers = await supabase.from('souhait_personnel').select('souhait_id,role_mission').eq('user_id', uid)
      const sids = [...new Set((pers.data || []).map(x => x.souhait_id).filter(Boolean))]
      const souh = sids.length
        ? await supabase.from('souhaits').select('id,beneficiaire_prenom,description,date_souhaitee,date_fin,date_realisee,statut,localisation,fictif').in('id', sids)
        : { data: [] }
      if (stop) return
      setParts(fusionParticipations(lignesActivites(acts.data, ins.data), lignesSouhaits(souh.data, pers.data)))
    })()
    return () => { stop = true }
  }, [uid])

  const set = (k,v) => setF(s => ({ ...s, [k]:v }))
  const setTypeBenevole = (v) => {
    setF(s => ({
      ...s,
      type_benevole: v,
      qualifications: qualificationsCompatibles(v, s.qualifications),
    }))
    // Le rôle de compte médical / non médical suit le type de bénévole.
    setProf(p => {
      if (!p || p.role === 'partenaire') return p
      if (v === 'medical' && (p.role === 'volontaire_non_medical' || p.role === 'volontaire_medical')) {
        return { ...p, role: 'volontaire_medical' }
      }
      if (v === 'non_medical' && (p.role === 'volontaire_non_medical' || p.role === 'volontaire_medical')) {
        return { ...p, role: 'volontaire_non_medical' }
      }
      return p
    })
  }
  function setRoleCompte(v) {
    setProf(p => ({ ...p, role: v }))
    if (v === 'volontaire_medical') setTypeBenevole('medical')
    if (v === 'volontaire_non_medical') setTypeBenevole('non_medical')
  }
  const setIn = (grp,k,v) => setF(s => ({ ...s, [grp]:{ ...s[grp], [k]:v } }))
  const toggleArr = (k, val) => setF(s => {
    const has = (s[k] || []).includes(val)
    const next = has ? s[k].filter(x => x !== val) : [...(s[k] || []), val]
    if (k === 'qualifications' && val === 'chauffeur' && has) {
      return { ...s, qualifications: next, permis: { ...s.permis, selection_medicale: false } }
    }
    return { ...s, [k]: next }
  })
  function setSelectionMedicale(on) {
    setF(s => {
      const permis = { ...s.permis, selection_medicale: on }
      return { ...s, permis, qualifications: qualificationsAvecSelection(s.qualifications, permis, true) }
    })
  }
  const toggleSpec = (val) => setF(s => ({ ...s, infirmier:{ ...s.infirmier, specialisations: s.infirmier.specialisations.includes(val) ? s.infirmier.specialisations.filter(x=>x!==val) : [...s.infirmier.specialisations, val] } }))
  function togglePref(cle) {
    setF(s => ({ ...s, notif_prefs: { ...prefsDepuisFiche(s), [cle]: !prefsDepuisFiche(s)[cle] } }))
  }
  function fixerRoleParticulier(oui) {
    if (oui) {
      const spec = rolesAvantNon.current.length ? rolesAvantNon.current : rolesAsblSpecifiques(f.roles_asbl)
      setRoleParticulier(true)
      set('roles_asbl', spec)
      setEquipeOuverte(equipeAsblOuverteParDefaut(spec))
      return
    }
    rolesAvantNon.current = rolesAsblSpecifiques(f.roles_asbl)
    setRoleParticulier(false)
    set('roles_asbl', [])
    setEquipeOuverte(null)
  }
  function toggleRangAsbl(role) {
    const cur = rolesAsblSpecifiques(f.roles_asbl)
    const next = cur.includes(role) ? cur.filter(x => x !== role) : [...cur, role]
    set('roles_asbl', next)
  }

  const estAmbu = f.qualifications.includes('ambulancier')
  const estInfi = f.qualifications.includes('infirmier')
  const estMed = f.qualifications.includes('medecin')
  const refAmbu = useMemo(() => competenceParCle(refCompetences, 'ambulancier'), [refCompetences])
  const refAmu = useMemo(() => competenceParCle(refCompetences, 'amu'), [refCompetences])
  const refInfi = useMemo(() => competenceParCle(refCompetences, 'infirmier'), [refCompetences])
  const competences = useMemo(() => lignesCompetence(f, refCompetences), [f, refCompetences])
  const comptesComp = compterCompetences(competences)
  const manques = prof ? manquesProfil(prof, f) : []
  const complet = manques.length ? Math.round(((8 - manques.length) / 8) * 100) : 100
  const participations = useMemo(() => {
    const fonction = fonctionDe(f)
    return parts.map(p => (p.fonction ? p : { ...p, fonction }))
  }, [parts, f])
  const anneesAct = useMemo(() => anneesBilan(participations), [participations])
  const listePeriode = useMemo(
    () => participations.filter(p => dansPeriode(p, periode)),
    [participations, periode],
  )
  const comptesAct = useMemo(() => compterBilanActivite(listePeriode), [listePeriode])
  const listeAct = useMemo(() => {
    const texte = qAct.trim().toLowerCase()
    if (!texte) return listePeriode
    return listePeriode.filter(p =>
      `${p.famille} ${p.titre} ${p.lieu} ${p.fonction} ${p.statut || ''}`.toLowerCase().includes(texte),
    )
  }, [listePeriode, qAct])
  const { souhaits: listeSouhaits, dps: listeDps } = useMemo(
    () => separerBilan(listeAct),
    [listeAct],
  )

  async function save() {
    if (!prof?.prenom || !prof?.nom) { setMsg({ t:'Prénom et nom requis.', ok:false }); return }
    let rolesAsbl = f.roles_asbl
    if (gestionRoles) {
      rolesAsbl = rolesAsblPourEnregistrement(roleParticulier, f.roles_asbl)
      if (roleParticulier && !rolesAsbl.length) {
        setMsg({ t:'Choisissez un rôle dans une équipe, ou passez le curseur sur Non.', ok:false })
        return
      }
    }
    setSaving(true)
    const qualifications = qualificationsAvecSelection(
      qualificationsCompatibles(f.type_benevole, f.qualifications),
      f.permis,
    )
    const adresse_detail = adresseDetailNormalisee(f.adresse_detail)
    const fiche = {
      ...f,
      qualifications,
      roles_asbl: rolesAsbl,
      adresse_detail,
      adresse: adresseLigne(adresse_detail) || f.adresse || '',
      services: servicesAdhesionNormalises(f.services),
      cotisations: cotisationsNormalisees(f.cotisations),
      appartenance: appartenanceNormalisee(f.appartenance, f.cotisations),
      tailles: taillesNormalisees(f.tailles, f.dotation),
      dotation: dotationNormalisee(f.dotation),
      administrateur: !!f.administrateur,
      ...autorisationsEffectives(f),
    }
    const patch = { prenom:prof.prenom, nom:prof.nom, fiche }
    // E-mail de connexion (identifiant) vs e-mail perso (fiche) : distincts.
    const emailConnexion = (prof.email || '').trim().toLowerCase()
    const emailPerso = (fiche.email_perso || '').trim().toLowerCase()
    if (!emailConnexion && emailPerso) {
      patch.email = emailPerso
    }
    // Staff : enregistrer l’e-mail de connexion via RPC (sync auth.users).
    if (peutGererFiches() && emailConnexion) {
      const { data: chg, error: chgErr } = await supabase.rpc('changer_email_connexion', {
        p_user_id: uid,
        p_email: emailConnexion,
      })
      if (chgErr || chg?.ok === false) {
        setSaving(false)
        setMsg({ t: chg?.error || chgErr?.message || 'Impossible de mettre à jour l’e-mail de connexion.', ok: false })
        return
      }
    }
    // Aligne le rôle de compte sur le type médical / non médical (coordinateurs inclus).
    let roleSauve = prof.role
    if (
      (peutChangerRoleCompte || peutAlignerTypeRole)
      && (roleSauve === 'volontaire_medical' || roleSauve === 'volontaire_non_medical' || !roleSauve)
    ) {
      if (f.type_benevole === 'medical') roleSauve = 'volontaire_medical'
      else if (f.type_benevole === 'non_medical') roleSauve = 'volontaire_non_medical'
    }
    if (peutChangerRoleCompte && roleSauve && roleSauve !== 'partenaire') {
      patch.role = roleSauve
    } else if (
      peutAlignerTypeRole
      && (prof.role === 'volontaire_medical' || prof.role === 'volontaire_non_medical')
      && roleSauve
      && roleSauve !== prof.role
    ) {
      patch.role = roleSauve
    }
    const { data, error } = await supabase.from('profiles')
      .update(patch)
      .eq('id', uid)
      .select('id,prenom,nom,email,role,fiche')
    setSaving(false)
    if (error) { setMsg({ t:'Erreur : ' + error.message, ok:false }); return }
    if (!data || data.length === 0) { setMsg({ t:"Rien n'a été enregistré (droits ou champ « fiche » manquant — appliquez 07_fiche_volontaire.sql).", ok:false }); return }
    setProf(data[0])
    const ficheSauvee = ficheDepuisProfil(data[0].fiche)
    setF(ficheSauvee)
    setRoleParticulier(aRoleAsblParticulier(ficheSauvee.roles_asbl))
    setMsg({ t:'Fiche enregistrée.', ok:true }); setTimeout(()=>setMsg(null), 3000)
    if (!userId) reload()
  }

  async function sauverPin({ pin, ancien }) {
    setSavingPin(true)
    setPinMsg(null)
    const { data, error } = await supabase.rpc('definir_pin_archive', { p_pin: pin, p_ancien: ancien || null })
    setSavingPin(false)
    if (error) { setPinMsg({ t: error.message, ok: false }); return false }
    if (data?.ok === false) { setPinMsg({ t: data.error || 'Impossible d’enregistrer le code.', ok: false }); return false }
    setAPin(true)
    setPinMsg({ t: 'Code enregistré. Il n’est pas affiché ensuite, seul vous le connaissez.', ok: true })
    return true
  }

  async function sauverPinSite({ pin, ancien }) {
    setSavingPinSite(true)
    setPinSiteMsg(null)
    const { data, error } = await supabase.rpc('definir_pin_site_prod', { p_pin: pin, p_ancien: ancien || null })
    setSavingPinSite(false)
    if (error) { setPinSiteMsg({ t: error.message, ok: false }); return false }
    if (data?.ok === false) { setPinSiteMsg({ t: data.error || 'Impossible d’enregistrer le code.', ok: false }); return false }
    setAPinSite(true)
    setPinSiteMsg({ t: 'PIN informatique enregistré. Il déverrouille le site officiel en maintenance.', ok: true })
    return true
  }

  async function basculerAccesBeta() {
    if (!peutReglerAccesBeta || !prof?.id) return
    const next = !prof.acces_beta
    setSavingBeta(true)
    const { data, error } = await supabase.rpc('definir_acces_beta', {
      p_user: prof.id,
      p_acces: next,
    })
    setSavingBeta(false)
    if (error) {
      setMsg({ t: error.message, ok: false })
      return
    }
    if (data?.ok === false) {
      setMsg({ t: data.error || 'Impossible de modifier l’accès bêta.', ok: false })
      return
    }
    setProf(p => (p ? { ...p, acces_beta: next } : p))
    setMsg({
      t: next
        ? 'Accès à la bêta accordé pour cette personne.'
        : 'Accès à la bêta retiré pour cette personne.',
      ok: true,
    })
    setTimeout(() => setMsg(null), 3000)
    if (maFiche) reload?.()
  }

  async function basculerEncoderDefraiementsAutrui() {
    if (!peutReglerAccesBeta || !prof?.id) return
    const next = !prof.peut_encoder_defraiements_autrui
    setSavingDefraiementsAutrui(true)
    const { data, error } = await supabase.rpc('definir_encoder_defraiements_autrui', {
      p_user: prof.id,
      p_acces: next,
    })
    setSavingDefraiementsAutrui(false)
    if (error) {
      setMsg({ t: error.message, ok: false })
      return
    }
    if (data?.ok === false) {
      setMsg({ t: data.error || 'Impossible de modifier ce droit.', ok: false })
      return
    }
    setProf(p => (p ? { ...p, peut_encoder_defraiements_autrui: next } : p))
    setMsg({
      t: next
        ? 'Cette personne peut encoder des défraiements pour les autres volontaires.'
        : 'Droit d’encoder pour autrui retiré (elle peut toujours encoder sa propre note).',
      ok: true,
    })
    setTimeout(() => setMsg(null), 3000)
    if (maFiche) reload?.()
  }

  if (!prof) return <Page title="Fiche volontaire"><p style={{ color:'var(--text-muted)' }}>Chargement…</p></Page>

  const anneeCotis = anneeCivile()
  const membreEffectif = estMembreEffectif(f, anneeCotis)
  const pillMembre = pillStatutMembre(f, anneeCotis)
  const onglets = [
    { v: 'info', l: 'Information' },
    { v: 'adhesion', l: 'Adhésion' },
    { v: 'dotation', l: 'Dotation' },
    { v: 'activite', l: 'Activité' },
    { v: 'competence', l: 'Compétence' },
    { v: 'document', l: 'Document' },
    { v: 'compte', l: 'Compte' },
  ]
  // Pastille ASBL (président, IT…) ; on n’affiche pas le rôle de compte
  // médical / non médical ici — déjà porté par type_benevole.
  const rolePill = aRoleAsblParticulier(f.roles_asbl)
    ? (libellesRolesAsblPropres(f.roles_asbl)[0] || 'Rôle dans l’ASBL')
    : (['volontaire_medical', 'volontaire_non_medical'].includes(prof.role)
      ? null
      : lblRoleCompte(prof.role))

  function donneesLivret() {
    const a = config.bases?.[0]?.adresse || {}
    const adresse = [[a.rue, a.numero].filter(Boolean).join(' '), [a.cp, a.localite].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    return {
      organisation: config.organisation?.nom || 'Heart’s Angels ASBL',
      adresse,
      logo: `${window.location.origin}${config.organisation?.logoUrl || '/icons/ha-logo-512-v4.png'}`,
      imprimePar: `${(moi?.nom || '').toUpperCase()} ${moi?.prenom || ''}`.trim(),
      civilite: civiliteLibelle(f.civilite),
      nom: prof.nom,
      prenom: prof.prenom,
      photo: f.photo_url || '',
      dateNaissance: f.date_naissance,
      lieuNaissance: f.lieu_naissance,
      adressePerso: f.adresse,
      telephone: f.telephone,
      email: prof.email,
      dateEngagement: f.date_engagement,
      competences,
      operations: participations,
    }
  }

  function recupererLivret() {
    if (!telechargerLivret(donneesLivret())) {
      setMsg({ t: 'Le livret n’a pas pu être téléchargé.', ok: false })
      return
    }
    setMsg({ t: 'Livret téléchargé. Ouvrez le fichier pour le lire, l’imprimer ou l’enregistrer en PDF.', ok: true })
    setTimeout(() => setMsg(null), 4000)
  }

  function imprimerLivret() {
    if (!ouvrirLivret(donneesLivret())) setMsg({ t: 'Le navigateur a bloqué la fenêtre du livret. Utilisez Récupérer.', ok: false })
  }

  return (
    <Page>
      <style>{CSS_FICHE}</style>
      {msg && <Card style={{ marginBottom:12, padding:'10px 14px', background: msg.ok?'#F0FAF0':'#FEF2F2', border:`1px solid ${msg.ok?'#C3E6C3':'#FCD5D5'}`, color: msg.ok?'#1E5C1E':'#991B1B' }}>{msg.t}</Card>}
      {(f.compte_a_configurer || !(prof.email || '').trim()) && (
        <Card style={{ marginBottom:12, padding:'10px 14px', background:'#FAEEDA', border:'1px solid #E8C98A', color:'#7A4E0B' }}>
          Cette personne est dans les volontaires mais n’a pas encore de compte. Dans Volontaires, utilisez « Configurer le compte » pour encoder son e-mail et lui envoyer le lien d’invitation.
        </Card>
      )}

      <header className="ha-fiche-head">
        <div className="ha-fiche-ident">
          <span className="ha-fiche-avatar">
            {f.photo_url ? <img src={f.photo_url} alt="" /> : `${(prof.prenom || '').charAt(0)}${(prof.nom || '').charAt(0)}`.toUpperCase()}
          </span>
          <div>
            {onBack && <button type="button" className="ha-fiche-retour" onClick={onBack}>Fiches</button>}
            <h1><span>{(prof.nom || '').toUpperCase()}</span> {prof.prenom}</h1>
            <div className="ha-fiche-pills">
              <span className={'ha-fiche-pill' + ((f.compte_a_configurer || !(prof.email || '').trim()) ? ' is-attente' : ' is-ok')}>
                {(f.compte_a_configurer || !(prof.email || '').trim()) ? 'Compte à configurer' : 'Actif'}
              </span>
              {f.type_benevole === 'medical' && <span className="ha-fiche-pill">Médical</span>}
              {f.type_benevole === 'non_medical' && <span className="ha-fiche-pill">Non médical</span>}
              <span className={'ha-fiche-pill' + (pillMembre.ok ? ' is-ok' : pillMembre.warn ? ' is-attente' : ' is-attente')}>
                {pillMembre.label}
              </span>
              {rolePill && <span className="ha-fiche-pill is-muted">{rolePill}</span>}
            </div>
            <button type="button" className="ha-fiche-complet" onClick={() => { setOnglet('info'); setVoirManques(v => !v) }}>
              <span className="ha-fiche-barre"><i style={{ width: `${complet}%` }} /></span>
              {complet} % du profil complété
            </button>
            {voirManques && (
              manques.length
                ? <ul className="ha-fiche-manques">{manques.map(m => <li key={m}>{m}</li>)}</ul>
                : <p className="ha-fiche-vide">Les informations du bilan sont remplies.</p>
            )}
          </div>
        </div>
        <div className="ha-fiche-actions">
          {(prof.email || '').trim() && <a className="ha-fiche-contact" href={`mailto:${prof.email}`}>Contacter</a>}
        </div>
      </header>

      <nav className="ha-fiche-onglets" aria-label="Fiche">
        {onglets.map(o => (
          <button key={o.v} type="button" className={onglet === o.v ? 'is-on' : ''} onClick={() => setOnglet(o.v)}>{o.l}</button>
        ))}
      </nav>

      <div>
      {onglet === 'info' && (
      <div className="ha-fiche-info">
        <aside className="ha-fiche-nav">
          <span className="ha-fiche-avatar is-lg">
            {f.photo_url ? <img src={f.photo_url} alt="" /> : `${(prof.prenom || '').charAt(0)}${(prof.nom || '').charAt(0)}`.toUpperCase()}
          </span>
          <input ref={fileRef} type="file" accept="image/*" onChange={uploadPhoto} style={{ display:'none' }} />
          <button type="button" className="ha-fiche-photo" onClick={() => fileRef.current?.click()}>{f.photo_url ? 'Changer la photo' : 'Ajouter une photo'}</button>
          <button type="button" className={panneau === 'profil' ? 'is-on' : ''} onClick={() => setPanneau('profil')}>Profil</button>
          <button type="button" className={panneau === 'prevenir' ? 'is-on' : ''} onClick={() => setPanneau('prevenir')}>Personne à prévenir</button>
        </aside>
        <div className="ha-fiche-panneau">
        {panneau === 'profil' && (
      <>
      <Card className="ha-fiche-carte" style={{ marginBottom:14 }}>
        <Sec>Informations de l’adhérent</Sec>
        <div className="ha-fiche-grille">
          <Sel label="Titre / civilité" value={f.civilite || ''} set={v => set('civilite', v)} options={[{ v:'', l:'Sélectionner' }, { v:'madame', l:'Madame' }, { v:'monsieur', l:'Monsieur' }]} />
          <F label="Prénom" value={prof.prenom||''} set={v=>setProf(p=>({...p,prenom:v}))} required />
          <F label="Nom" value={prof.nom||''} set={v=>setProf(p=>({...p,nom:v}))} required />
          <F label="Date de naissance" type="date" value={f.date_naissance} set={v=>set('date_naissance',v)} />
          <F label="Lieu de naissance" value={f.lieu_naissance || ''} set={v=>set('lieu_naissance', v)} />
          <F
            label="Registre national"
            value={formatRegistreNational(f.registre_national || '')}
            set={v => set('registre_national', formatRegistreNational(v))}
            placeholder="XX.XX.XX-XXX.XX"
          />
        </div>
      </Card>
      <Card className="ha-fiche-carte" style={{ marginBottom:0 }}>
        <Sec>Coordonnées</Sec>
        <div className="ha-fiche-grille">
          <F
            label="E-mail de connexion"
            type="email"
            value={prof.email || ''}
            set={peutGererFiches() ? (v => setProf(p => ({ ...p, email: v }))) : () => {}}
            readOnly={!peutGererFiches()}
            placeholder="ex. nom@heartsangels.be"
          />
          <F
            label="E-mail personnel"
            type="email"
            value={f.email_perso || ''}
            set={v => set('email_perso', v)}
            placeholder="ex. prenom@gmail.com"
          />
          <div style={{ gridColumn: '1 / -1', fontSize: 12.5, color: 'var(--text-muted)', marginTop: -6, marginBottom: 8, lineHeight: 1.45 }}>
            Connexion = identifiant de l’app. Perso = contact hors connexion (ne sert pas à se connecter).
          </div>
          <PhoneF label="Téléphone" value={f.telephone} set={v=>set('telephone',v)} />
          <F label="IBAN (défraiements)" value={f.iban||''} set={v=>set('iban', v.toUpperCase())} placeholder="BE00 0000 0000 0000" />
          <div style={{ gridColumn: '1 / -1' }}>
            <AddressFields
              value={adresseDetailNormalisee(f.adresse_detail)}
              set={v => set('adresse_detail', adresseDetailNormalisee(v))}
              wazeMode="planifier"
            />
          </div>
        </div>
      </Card>
      </>
      )}
        {panneau === 'prevenir' && (
      <Card className="ha-fiche-carte" style={{ marginBottom:0 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
          <Sec noMargin>Personne à prévenir</Sec>
          <Btn kind="soft" onClick={()=>set('contacts_urgence',[...f.contacts_urgence,{ prenom:'', nom:'', affiliation:'', telephone:'' }])}>+ Ajouter</Btn>
        </div>
        {f.contacts_urgence.length===0 && <div style={{ fontSize:13, color:'var(--text-muted)' }}>Aucun contact.</div>}
        <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
          {f.contacts_urgence.map((c,i)=>(
            <div key={i} style={{ border:'1px solid var(--border)', borderRadius:10, padding:'10px 12px', background:'var(--bg-alt)' }}>
              <div className="ha-fiche-grille" style={{ gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))' }}>
                <F label="Prénom" value={c.prenom} set={v=>set('contacts_urgence',f.contacts_urgence.map((x,j)=>j===i?{...x,prenom:v}:x))} />
                <F label="Nom" value={c.nom} set={v=>set('contacts_urgence',f.contacts_urgence.map((x,j)=>j===i?{...x,nom:v}:x))} />
                <F label="Affiliation (lien)" value={c.affiliation} set={v=>set('contacts_urgence',f.contacts_urgence.map((x,j)=>j===i?{...x,affiliation:v}:x))} />
                <PhoneF label="Téléphone" value={c.telephone} set={v=>set('contacts_urgence',f.contacts_urgence.map((x,j)=>j===i?{...x,telephone:v}:x))} />
              </div>
              <Btn kind="danger" onClick={()=>set('contacts_urgence',f.contacts_urgence.filter((_,j)=>j!==i))} style={{ padding:'4px 10px', marginTop:6 }}>Retirer</Btn>
            </div>
          ))}
        </div>
      </Card>
        )}
        </div>
      </div>
      )}

      {onglet === 'adhesion' && (
        <AdhesionRh
          f={f}
          set={set}
          peutEcrire={gestionQualif}
          annee={anneeCotis}
          membreEffectif={membreEffectif}
          uid={uid}
          onFiche={nf => setF(nf)}
          onMsg={setMsg}
        />
      )}

      {onglet === 'dotation' && (
        <DotationRh
          f={f}
          set={set}
          peutEcrireRemises={gestionQualif}
          peutEcrireTailles={gestionQualif || maFiche}
          uid={uid}
          maFiche={maFiche}
        />
      )}

      {onglet === 'activite' && (
        <section className="ha-fiche-bloc">
          <LivretCarte maFiche={maFiche} onRecuperer={recupererLivret} onImprimer={imprimerLivret} />
          <div className="ha-fiche-stats">
            <Stat label="Souhaits inscrits" valeur={comptesAct.souhaitsInscrits} />
            <Stat label="Réalisés" valeur={comptesAct.souhaitsRealises} />
            <Stat label="Non réalisés" valeur={comptesAct.souhaitsNonRealises} />
            <Stat label="DPS" valeur={comptesAct.dps} />
          </div>
          <div className="ha-fiche-outils">
            <select aria-label="Année" value={periode} onChange={e => setPeriode(e.target.value)}>
              <option value="passe">Toutes les années (passé)</option>
              {anneesAct.map(an => (
                <option key={an} value={String(an)}>{an}</option>
              ))}
            </select>
            <input type="search" placeholder="Rechercher" aria-label="Rechercher une participation" value={qAct} onChange={e => setQAct(e.target.value)} />
          </div>
          {listeAct.length === 0 ? (
            <div className="ha-fiche-vide-carte">
              <strong>Aucune participation passée</strong>
              <p>
                {participations.length === 0
                  ? 'Aucun souhait ni DPS n’est encore lié à cette fiche.'
                  : 'Rien sur cette période (le futur est exclu du bilan).'}
              </p>
              {periode !== 'passe' && <button type="button" onClick={() => setPeriode('passe')}>Toutes les années</button>}
            </div>
          ) : (
            <>
              <h3 className="ha-fiche-sous-titre" style={{ margin: '16px 0 8px', fontSize: 15, color: 'var(--heading)' }}>Souhaits</h3>
              {listeSouhaits.length === 0 ? (
                <p className="ha-fiche-vide">Aucun souhait passé sur cette période.</p>
              ) : (
                <div className="ha-fiche-table-wrap">
                  <table className="ha-fiche-table">
                    <thead>
                      <tr><th>Date</th><th>Statut</th><th>Description</th><th>Fonction</th></tr>
                    </thead>
                    <tbody>
                      {listeSouhaits.map(p => (
                        <tr key={p.id}>
                          <td>{fmtDate(p.date) || '—'}</td>
                          <td>{libelleStatutSouhaitBilan(p.statut)}</td>
                          <td>
                            {p.lien ? <Link to={p.lien}>{p.titre}</Link> : p.titre}
                            {p.lieu ? <span className="ha-fiche-lieu">{p.lieu}</span> : null}
                          </td>
                          <td>{p.fonction || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <h3 className="ha-fiche-sous-titre" style={{ margin: '20px 0 8px', fontSize: 15, color: 'var(--heading)' }}>DPS</h3>
              {listeDps.length === 0 ? (
                <p className="ha-fiche-vide">Aucun DPS passé sur cette période.</p>
              ) : (
                <div className="ha-fiche-table-wrap">
                  <table className="ha-fiche-table">
                    <thead>
                      <tr><th>Date</th><th>Type</th><th>Description</th><th>Heures</th><th>Fonction</th></tr>
                    </thead>
                    <tbody>
                      {listeDps.map(p => (
                        <tr key={p.id}>
                          <td>{fmtDate(p.date) || '—'}</td>
                          <td>{p.famille}</td>
                          <td>
                            {p.lien ? <Link to={p.lien}>{p.titre}</Link> : p.titre}
                            {p.lieu ? <span className="ha-fiche-lieu">{p.lieu}</span> : null}
                          </td>
                          <td>{fmtHeures(p.heures)}</td>
                          <td>{p.fonction || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {onglet === 'competence' && (
        <section className="ha-fiche-bloc">
          <div className="ha-fiche-stats">
            <Stat label="Compétences détenues" valeur={comptesComp.detenues} />
            <Stat label="Bientôt expirées" valeur={comptesComp.bientot} />
            <Stat label="Expirées" valeur={comptesComp.expirees} />
          </div>
          {competences.length === 0 ? (
            <p className="ha-fiche-vide">Aucune compétence enregistrée.</p>
          ) : (
            <div className="ha-fiche-table-wrap">
              <table className="ha-fiche-table">
                <thead>
                  <tr><th>Catégorie</th><th>Compétence</th><th>Statut</th><th>Expiration</th></tr>
                </thead>
                <tbody>
                  {competences.map((c, i) => (
                    <tr key={i}>
                      <td>{c.categorie}</td>
                      <td>{c.description}</td>
                      <td><span className={'ha-fiche-statut is-' + c.statut}>{c.statut === 'expiree' ? 'Expirée' : c.statut === 'bientot' ? 'Bientôt expirée' : c.statut === 'secondaire' ? 'Secondaire' : 'Principale'}</span></td>
                      <td>{c.expiration}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {onglet === 'compte' && (
      <Card style={{ marginBottom:14 }}>
        <Sec>Rôle de compte</Sec>
        <div style={{ fontSize:12, color:'var(--text-muted)', marginBottom:8 }}>
          Accès à l’application (administrateur, président, volontaire…). Infirmier(ère), médecin, ambulancier(ère) se choisissent dans les qualifications, pas ici.
        </div>
        {peutChangerRoleCompte ? (
          <div style={{ maxWidth:280 }}>
            <Sel label="Rôle de compte" value={prof.role || ''} set={setRoleCompte} options={ROLES_COMPTE} />
          </div>
        ) : (
          <div style={{ fontSize:13.5 }}>{lblRoleCompte(prof.role)}</div>
        )}
      </Card>
      )}

      {onglet === 'compte' && peutReglerAccesBeta && (
        <Card style={{ marginBottom:14 }}>
          <Sec>Accès version bêta</Sec>
          <div style={{ fontSize:12.5, color:'var(--text-muted)', marginBottom:10, lineHeight:1.45 }}>
            Sans cette autorisation, la personne ne peut pas utiliser appbetaapp.heartsangels.be.
            Le site officiel reste accessible selon les règles habituelles.
          </div>
          <Toggle
            label={prof.acces_beta ? 'Accès bêta autorisé' : 'Accès bêta refusé'}
            on={!!prof.acces_beta}
            onClick={() => { if (!savingBeta) basculerAccesBeta() }}
          />
          {savingBeta && (
            <div style={{ fontSize:12.5, color:'var(--text-muted)', marginTop:8 }}>Enregistrement…</div>
          )}
        </Card>
      )}

      {onglet === 'compte' && peutReglerAccesBeta && (
        <Card style={{ marginBottom:14 }}>
          <Sec>Défraiements pour autrui</Sec>
          <div style={{ fontSize:12.5, color:'var(--text-muted)', marginBottom:10, lineHeight:1.45 }}>
            Tout le monde peut encoder sa propre note. Ce curseur autorise en plus à encoder
            une note pour un autre volontaire (sans ouvrir les validations trésorerie).
          </div>
          <Toggle
            label={prof.peut_encoder_defraiements_autrui
              ? 'Peut encoder pour les autres'
              : 'Ne peut encoder que pour soi'}
            on={!!prof.peut_encoder_defraiements_autrui}
            onClick={() => { if (!savingDefraiementsAutrui) basculerEncoderDefraiementsAutrui() }}
          />
          {savingDefraiementsAutrui && (
            <div style={{ fontSize:12.5, color:'var(--text-muted)', marginTop:8 }}>Enregistrement…</div>
          )}
        </Card>
      )}

      {onglet === 'competence' && gestionQualif && (
      <Card style={{ marginBottom:14 }}>
        <Sec>Type de bénévole & qualifications</Sec>
        {gestionQualif ? (
          <>
            <div style={{ maxWidth:280 }}>
              <Sel label="Type de bénévole" value={f.type_benevole} set={setTypeBenevole} options={[{v:'',l:'—'},{v:'medical',l:'Médical'},{v:'non_medical',l:'Non médical'}]} />
            </div>
            <label style={lbl}>Qualifications</label>
            <Chips options={qualifsPourType(f.type_benevole)} selected={f.qualifications} onToggle={v=>toggleArr('qualifications',v)} />
          </>
        ) : (
          <>
            <div style={{ fontSize:13.5, marginBottom:10 }}><span style={{ color:'var(--text-muted)' }}>Type : </span>{f.type_benevole==='medical'?'Médical':f.type_benevole==='non_medical'?'Non médical':'—'}</div>
            <label style={lbl}>Qualifications</label>
            <ReadPills options={QUALIFS} selected={f.qualifications} vide="Aucune qualification attribuée par un coordinateur." />
          </>
        )}
      </Card>
      )}

      {/* Ambulancier */}
      {onglet === 'competence' && gestionQualif && estAmbu && (
        <Card style={{ marginBottom:14 }}>
          <Sec>{refAmbu?.libelle || 'ATNUP'}</Sec>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))', gap:'0 20px' }}>
            {(refAmbu?.besoin_numero ?? true) && (
              <>
                <F
                  label={labelNumeroCompetence(refAmbu || { libelle: 'ATNUP', label_numero: 'visa', besoin_numero: true })}
                  value={f.ambulancier.visa_atnup}
                  set={v=>setIn('ambulancier','visa_atnup',v)}
                  required={!!(refAmbu?.besoin_numero ?? true)}
                />
                <F
                  label={`${refAmbu?.libelle || 'ATNUP'} — valide jusqu’au`}
                  type="date"
                  value={f.ambulancier.atnup_validite || ''}
                  set={v=>setIn('ambulancier','atnup_validite',v)}
                />
              </>
            )}
            {refAmu?.besoin_numero && (
              <>
                <F
                  label={labelNumeroCompetence(refAmu)}
                  value={f.ambulancier.badge_112}
                  set={v=>setIn('ambulancier','badge_112',v)}
                  required
                />
                <F
                  label={`${refAmu?.libelle || 'AMU'} — valide jusqu’au`}
                  type="date"
                  value={f.ambulancier.badge_112_validite || ''}
                  set={v=>setIn('ambulancier','badge_112_validite',v)}
                />
              </>
            )}
          </div>
          <div style={{ fontSize:12.5, color:'var(--text-muted)', marginTop:8 }}>
            Secours : sans {refAmu?.libelle || 'AMU'} = rang {refAmbu?.libelle || 'ATNUP'} (2) ; avec {refAmu?.libelle || 'AMU'} = rang {refAmu?.libelle || 'AMU'} (3).
          </div>
        </Card>
      )}

      {/* Infirmier */}
      {onglet === 'competence' && gestionQualif && estInfi && (
        <Card style={{ marginBottom:14 }}>
          <Sec>{refInfi?.libelle || 'Infirmiers'}</Sec>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))', gap:'0 20px', maxWidth:560 }}>
            {(refInfi?.besoin_numero ?? true) && (
              <>
                <F
                  label={labelNumeroCompetence(refInfi || { libelle: 'Infirmiers', label_numero: 'visa', besoin_numero: true }, { obligatoire: true })}
                  value={f.infirmier.visa}
                  set={v=>setIn('infirmier','visa',v)}
                  required={!!(refInfi?.besoin_numero ?? true)}
                />
                <F label={`${refInfi?.libelle || 'Infirmiers'} — valide jusqu’au`} type="date" value={f.infirmier.visa_validite || ''} set={v=>setIn('infirmier','visa_validite',v)} />
              </>
            )}
          </div>
          <label style={lbl}>Spécialisation(s)</label>
          <Chips options={SPECIALISATIONS_INF} selected={f.infirmier.specialisations} onToggle={toggleSpec} />
          <div style={{ fontSize:12.5, color:'var(--text-muted)', marginTop:8 }}>
            Spécialisation SIAMU = rang 5 (requis pour PMA CAT 1 et CAT 0).
          </div>
        </Card>
      )}

      {onglet === 'competence' && gestionQualif && estMed && (
        <Card style={{ marginBottom:14 }}>
          <Sec>Médecin</Sec>
          <Toggle
            label="Médecin urgentiste (rang 7 secours)"
            on={!!f.medecin?.urgentiste}
            onClick={() => setIn('medecin', 'urgentiste', !f.medecin?.urgentiste)}
          />
          <div style={{ fontSize:12.5, color:'var(--text-muted)', marginTop:8 }}>
            Sans cette case : rang médecin (6).
          </div>
        </Card>
      )}

      {/* Rôles ASBL : éditeur pour coord./accès total ; le simple volontaire ne voit rien. */}
      {onglet === 'compte' && gestionRoles ? (
        <Card style={{ marginBottom:14 }}>
          <Sec>Rôle dans l'ASBL</Sec>
          <EditeurRolesAsbl
            particulier={roleParticulier}
            onParticulier={fixerRoleParticulier}
            roles={f.roles_asbl}
            onToggleRang={toggleRangAsbl}
            equipeOuverte={equipeOuverte}
            setEquipeOuverte={setEquipeOuverte}
          />
        </Card>
      ) : onglet === 'compte' && aRoleAsblParticulier(f.roles_asbl) ? (
        <Card style={{ marginBottom:14 }}>
          <RolesAsblLecture roles={f.roles_asbl} />
        </Card>
      ) : null}

      {onglet === 'compte' && maFiche && <ReglageDeuxFacteurs />}

      {onglet === 'compte' && pinEligible && (
        <Card style={{ marginBottom:14 }}>
          <Sec>Code d’ouverture des dossiers verrouillés</Sec>
          <FormPinFiche aPin={aPin} onSauver={sauverPin} saving={savingPin} msg={pinMsg} />
        </Card>
      )}

      {onglet === 'compte' && pinSiteEligible && (
        <Card style={{ marginBottom:14 }}>
          <Sec>PIN informatique — site officiel</Sec>
          <FormPinSiteProdFiche
            aPin={aPinSite}
            onSauver={sauverPinSite}
            saving={savingPinSite}
            msg={pinSiteMsg}
          />
        </Card>
      )}

      {onglet === 'compte' && prefsNotif && typesNotifVisibles.length > 0 && (
        <Card style={{ marginBottom:14 }}>
          <Sec>Notifications reçues</Sec>
          <div style={{ fontSize:12.5, color:'var(--text-muted)', marginBottom:10 }}>
            Uniquement les alertes que votre rôle peut recevoir. Décochez celles que vous ne voulez plus. Une alerte d’équipe disparaît pour toute l’équipe dès qu’une personne la marque traitée. Le rappel de mission arrive sur le téléphone et la montre, la veille au matin et au soir, sans rester dans la cloche.
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
            {typesNotifVisibles.map(t => (
              <Toggle
                key={t.v}
                label={`${t.icon} ${t.l}`}
                on={!!(f.notif_prefs || {})[t.v]}
                onClick={() => togglePref(t.v)}
              />
            ))}
          </div>
        </Card>
      )}

      {/* Permis */}
      {onglet === 'competence' && gestionQualif && (
      <Card style={{ marginBottom:14 }}>
        <Sec>Permis de conduire</Sec>
        <div style={{ display:'flex', gap:16, flexWrap:'wrap', marginBottom:10 }}>
          {['B','C','E'].map(c => <Toggle key={c} label={`Permis ${c}`} on={f.permis[c]} onClick={()=>setIn('permis',c,!f.permis[c])} />)}
          <Toggle label="Sélection médicale" on={!!f.permis.selection_medicale} onClick={() => setSelectionMedicale(!f.permis.selection_medicale)} />
        </div>
        <div style={{ fontSize:12.5, color:'var(--text-muted)', marginBottom:10 }}>
          Dès que la sélection médicale est cochée, la qualification Chauffeur l’est aussi. La décocher retire Chauffeur.
        </div>
        {f.permis.selection_medicale && (
          <div style={{ maxWidth:240 }}>
            <F label="Sélection médicale — valide jusqu'au" type="date" value={f.permis.selection_validite} set={v=>setIn('permis','selection_validite',v)} />
          </div>
        )}
      </Card>
      )}

      {onglet === 'document' && (
        <>
          <LivretCarte maFiche={maFiche} onRecuperer={recupererLivret} onImprimer={imprimerLivret} />
          {gestionQualif && (
            <DocumentsRh
              uid={uid}
              fiche={f}
              peutEcrire={gestionQualif}
              onFiche={nf => setF(nf)}
              onMsg={setMsg}
            />
          )}
        </>
      )}

      </div>
      {(onglet === 'info' || onglet === 'adhesion' || onglet === 'dotation' || onglet === 'compte' || (onglet === 'competence' && gestionQualif)) && (
        <Btn
          onClick={save}
          disabled={saving || (onglet === 'adhesion' && !gestionQualif) || (onglet === 'dotation' && !gestionQualif && !maFiche)}
          style={{ width: '100%', marginTop: 14 }}
        >
          {saving ? 'Enregistrement…' : (seulementCoordonnees && onglet === 'dotation' ? '✓ Enregistrer mes tailles' : (seulementCoordonnees && onglet !== 'adhesion' ? '✓ Enregistrer mes coordonnées' : '✓ Enregistrer la fiche'))}
        </Btn>
      )}
    </Page>
  )
}

function AdhesionRh({ f, set, peutEcrire, annee, membreEffectif, uid, onFiche, onMsg }) {
  const [mailBusy, setMailBusy] = useState(false)
  const cotisations = cotisationsNormalisees(f.cotisations)
  const courante = cotisations.find(c => c.annee === annee) || {
    annee, en_ordre: false, date_paiement: '', montant: '', notes: '',
  }
  const appartenance = appartenanceNormalisee(f.appartenance, f.cotisations)
  const services = servicesAdhesionNormalises(f.services)
  const anneesListe = [...new Set([annee, annee - 1, annee - 2, ...cotisations.map(c => c.annee)])]
    .filter((y, i, a) => a.indexOf(y) === i)
    .sort((a, b) => b - a)
  const besoinJustif = appartenance.statut === 'suspendu' || appartenance.statut === 'exclu'
  const situationSel = appartenance.statut === 'effectif' ? '' : (appartenance.statut || '')
  const auth = autorisationsEffectives(f)
  const docs = Array.isArray(f.documents) ? f.documents : []

  function majFiche(patch) {
    Object.entries(patch).forEach(([k, v]) => set(k, v))
  }

  function majCotis(patch) {
    const next = appliquerCotisationAg(f, { ...courante, ...patch, annee, en_ordre: courante.en_ordre })
    majFiche({ appartenance: next.appartenance, cotisations: next.cotisations })
  }

  function majSituation(patch) {
    if (!peutEcrire) return
    const next = appliquerStatutMembre(f, { ...appartenance, annee, ...patch })
    majFiche({ appartenance: next.appartenance, cotisations: next.cotisations })
  }

  async function envoyerRenouvellementTest() {
    if (!peutEcrire || mailBusy) return
    setMailBusy(true)
    try {
      const { envoyerRenouvellementAdhesion } = await import('@/lib/envoyerInvitation')
      const r = await envoyerRenouvellementAdhesion({ userId: uid, annee, force: true })
      if (r.ok) onMsg?.({ t: 'Mail de renouvellement envoyé.', ok: true })
      else onMsg?.({ t: r.error || 'Envoi impossible.', ok: false })
      setTimeout(() => onMsg?.(null), 3500)
    } catch (e) {
      onMsg?.({ t: e.message || 'Envoi impossible.', ok: false })
    } finally {
      setMailBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card style={{ marginBottom: 0 }}>
        <Sec>Adhésion</Sec>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '0 16px' }}>
          <F
            label="Date d’adhésion"
            type="date"
            value={f.date_engagement || ''}
            set={v => set('date_engagement', v)}
            disabled={!peutEcrire}
          />
          <F
            label="Fonction administrative"
            value={f.fonction_administrative || ''}
            set={v => set('fonction_administrative', v)}
            disabled={!peutEcrire}
            placeholder="ex. Secrétariat, trésorerie…"
          />
        </div>
        <div style={{ marginTop: 8 }}>
          <Toggle
            label="Administrateur"
            on={!!f.administrateur}
            onClick={() => peutEcrire && set('administrateur', !f.administrateur)}
          />
        </div>
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--text-muted)', marginBottom: 8 }}>Services</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 8 }}>
            {SERVICES_ADHESION.map(s => (
              <Toggle
                key={s.v}
                label={s.l}
                on={!!services[s.v]}
                onClick={() => peutEcrire && set('services', { ...services, [s.v]: !services[s.v] })}
              />
            ))}
          </div>
        </div>
      </Card>

      <Card style={{ marginBottom: 0 }}>
        <Sec>Cotisation — membre effectif AG {annee}</Sec>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          La cotisation annuelle confère le statut de <strong>membre effectif de l’assemblée générale</strong>.
          Le 1<sup>er</sup> décembre, un mail de renouvellement part automatiquement à tous ceux
          en ordre pour l’année en cours (adhésion {annee + 1}).
        </p>
        <Toggle
          label={`En ordre de cotisation ${annee} (membre effectif AG)`}
          on={!!courante.en_ordre && appartenance.statut !== 'suspendu' && appartenance.statut !== 'exclu'}
          onClick={() => {
            if (!peutEcrire) return
            const next = appliquerCotisationAg(f, {
              ...courante,
              annee,
              en_ordre: !courante.en_ordre,
            })
            majFiche({ appartenance: next.appartenance, cotisations: next.cotisations })
          }}
        />
        {membreEffectif && (
          <p style={{ margin: '8px 0 0', fontSize: 13, color: '#3B6D11', fontWeight: 650 }}>
            Membre effectif de l’assemblée générale — {annee}.
          </p>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: '0 16px', marginTop: 10 }}>
          <F
            label="Date de paiement"
            type="date"
            value={courante.date_paiement || ''}
            set={v => majCotis({ date_paiement: v })}
            disabled={!peutEcrire}
          />
          <F
            label="Montant (€)"
            value={courante.montant || ''}
            set={v => majCotis({ montant: v })}
            disabled={!peutEcrire}
            placeholder="ex. 20"
          />
          <F
            label="Notes"
            value={courante.notes || ''}
            set={v => majCotis({ notes: v })}
            disabled={!peutEcrire}
            placeholder="Référence, mode de paiement…"
          />
        </div>
        {anneesListe.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12.5, fontWeight: 650, color: 'var(--text-muted)', marginBottom: 6 }}>Historique</div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {anneesListe.map(y => {
                const row = cotisations.find(c => c.annee === y)
                const ok = !!row?.en_ordre
                return (
                  <li key={y} style={{
                    display: 'flex', justifyContent: 'space-between', gap: 10,
                    padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13.5,
                  }}>
                    <span>{y}{y === annee ? ' (en cours)' : ''}</span>
                    <span style={{ color: ok ? '#3B6D11' : '#A32D2D', fontWeight: 650 }}>
                      {ok ? 'En ordre' : 'Non en ordre'}
                    </span>
                  </li>
                )
              })}
            </ul>
            {peutEcrire && (
              <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[annee - 1, annee - 2].filter(y => !cotisations.some(c => c.annee === y)).map(y => (
                  <Btn
                    key={y}
                    kind="soft"
                    onClick={() => {
                      const next = appliquerCotisationAg(f, {
                        annee: y, en_ordre: true, date_paiement: `${y}-01-01`,
                      })
                      // Historique d’une autre année : ne pas écraser le statut de l’année en cours.
                      set('cotisations', next.cotisations)
                    }}
                  >
                    Marquer {y} en ordre
                  </Btn>
                ))}
              </div>
            )}
          </div>
        )}
        {peutEcrire && courante.en_ordre && (
          <div style={{ marginTop: 12 }}>
            <Btn kind="soft" onClick={envoyerRenouvellementTest} disabled={mailBusy}>
              {mailBusy ? 'Envoi…' : 'Envoyer le mail de renouvellement (test)'}
            </Btn>
          </div>
        )}
        {!peutEcrire && (
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '10px 0 0' }}>
            Consultation seule — la RH encode les cotisations.
          </p>
        )}
      </Card>

      <Card style={{ marginBottom: 0 }}>
        <Sec>Situation du membre</Sec>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Hors cotisation AG : bénévole de l’année, inactif, suspendu (justification + dates)
          ou exclu (justification + date). Le membre effectif AG se pose via la cotisation ci-dessus.
        </p>
        {appartenance.statut === 'effectif' && (
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#3B6D11', fontWeight: 650 }}>
            Actuellement membre effectif AG {annee} (cotisation en ordre).
          </p>
        )}
        <Sel
          label="Situation"
          value={situationSel}
          set={v => majSituation({
            statut: v,
            annee: v === 'benevole' ? annee : appartenance.annee,
            justification: (v === 'suspendu' || v === 'exclu') ? appartenance.justification : '',
            date_debut: (v === 'suspendu' || v === 'exclu') ? appartenance.date_debut : '',
            date_fin: v === 'suspendu' ? appartenance.date_fin : '',
          })}
          options={[{ v: '', l: appartenance.statut === 'effectif' ? '— Effectif AG (cotisation) —' : '— À définir —' }, ...STATUTS_SITUATION.map(s => ({ v: s.v, l: s.l }))]}
          disabled={!peutEcrire}
        />
        {appartenance.statut === 'benevole' && (
          <p style={{ margin: '8px 0 0', fontSize: 13, color: '#3B6D11', fontWeight: 650 }}>
            Bénévole de l’année {annee} (sans cotisation AG).
          </p>
        )}
        {appartenance.statut === 'inactif' && (
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            Membre inactif — hors activité pour l’association.
          </p>
        )}
        {besoinJustif && (
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <F
              label="Justification"
              value={appartenance.justification || ''}
              set={v => majSituation({ justification: v })}
              disabled={!peutEcrire}
              placeholder={appartenance.statut === 'exclu' ? 'Motif d’exclusion…' : 'Motif de suspension…'}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: '0 16px' }}>
              <F
                label={appartenance.statut === 'exclu' ? 'Date d’exclusion' : 'Début de suspension'}
                type="date"
                value={appartenance.date_debut || ''}
                set={v => majSituation({ date_debut: v })}
                disabled={!peutEcrire}
              />
              {appartenance.statut === 'suspendu' && (
                <F
                  label="Fin de suspension"
                  type="date"
                  value={appartenance.date_fin || ''}
                  set={v => majSituation({ date_fin: v })}
                  disabled={!peutEcrire}
                />
              )}
            </div>
          </div>
        )}
        {!peutEcrire && (
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '10px 0 0' }}>
            Consultation seule — la RH encode la situation.
          </p>
        )}
      </Card>

      <Card style={{ marginBottom: 0 }}>
        <Sec>Autorisations</Sec>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Une case n’est valide que si le <strong>document signé</strong> est joint.
          Sans document : rien n’est considéré comme autorisé.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <AutorisationAvecDoc
            label="Autorisation photos"
            flagKey="autorisation_photos"
            docType={DOC_AUTORISATION_PHOTOS}
            on={auth.autorisation_photos}
            docs={docs}
            f={f}
            uid={uid}
            peutEcrire={peutEcrire}
            set={set}
            onFiche={onFiche}
            onMsg={onMsg}
          />
          <AutorisationAvecDoc
            label="Autorisation diffusion des coordonnées en interne"
            flagKey="autorisation_diffusion_interne"
            docType={DOC_AUTORISATION_DIFFUSION}
            on={auth.autorisation_diffusion_interne}
            docs={docs}
            f={f}
            uid={uid}
            peutEcrire={peutEcrire}
            set={set}
            onFiche={onFiche}
            onMsg={onMsg}
          />
        </div>
        <div style={{ marginTop: 12 }}>
          <F
            label="Notes RH"
            value={f.notes_rh || ''}
            set={v => set('notes_rh', v)}
            disabled={!peutEcrire}
            placeholder="Notes internes sur l’adhérent…"
          />
        </div>
      </Card>
    </div>
  )
}

function AutorisationAvecDoc({
  label, flagKey, docType, on, docs, f, uid, peutEcrire, set, onFiche, onMsg,
}) {
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)
  const fichiers = docs.filter(d => d.type === docType)
  const aDoc = fichiers.length > 0

  async function persisterDocs(liste, texte, flag) {
    const nf = { ...f, documents: liste, [flagKey]: !!flag }
    onFiche?.(nf)
    set(flagKey, !!flag)
    set('documents', liste)
    const { error } = await supabase.from('profiles').update({ fiche: nf }).eq('id', uid)
    if (error) { onMsg?.({ t: error.message, ok: false }); return false }
    if (texte) {
      onMsg?.({ t: texte, ok: true })
      setTimeout(() => onMsg?.(null), 2500)
    }
    return true
  }

  async function ouvrir(doc) {
    const { data, error } = await supabase.storage.from(BUCKET_RH).createSignedUrl(doc.path, 3600)
    if (error || !data?.signedUrl) { onMsg?.({ t: error?.message || 'Ouverture impossible.', ok: false }); return }
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  async function telecharger(file) {
    if (!file || !peutEcrire) return
    if (file.size > 15 * 1024 * 1024) { onMsg?.({ t: 'Document trop lourd (max 15 Mo).', ok: false }); return }
    if (file.type && !MIME_RH.includes(file.type)) { onMsg?.({ t: 'Format accepté : PDF, JPG ou PNG.', ok: false }); return }
    const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
    setBusy(true)
    const up = await supabase.storage.from(BUCKET_RH).upload(`${uid}/${id}.${ext}`, file, {
      upsert: false,
      contentType: file.type || undefined,
    })
    if (up.error) { setBusy(false); onMsg?.({ t: up.error.message, ok: false }); return }
    const doc = {
      id, type: docType, nom: label, path: `${uid}/${id}.${ext}`,
      mime: file.type || '', taille: file.size, ajoute_le: new Date().toISOString(),
    }
    await persisterDocs([...docs, doc], 'Document signé enregistré — autorisation active.', true)
    setBusy(false)
  }

  async function retirer(doc) {
    if (!peutEcrire || !confirm(`Retirer ${doc.nom || 'ce document'} ?`)) return
    setBusy(true)
    await supabase.storage.from(BUCKET_RH).remove([doc.path])
    const reste = docs.filter(d => d.id !== doc.id)
    const encore = reste.some(d => d.type === docType)
    await persisterDocs(reste, encore ? 'Document retiré.' : 'Document retiré — autorisation annulée.', encore)
    setBusy(false)
  }

  function basculer() {
    if (!peutEcrire || busy) return
    if (on) {
      set(flagKey, false)
      return
    }
    if (aDoc) {
      set(flagKey, true)
      return
    }
    inputRef.current?.click()
  }

  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
      <Toggle label={label} on={on} onClick={basculer} />
      {!on && !aDoc && (
        <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
          Aucun document signé — l’autorisation n’est pas active.
        </p>
      )}
      {aDoc && (
        <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {fichiers.map(d => (
            <div key={d.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '8px 10px', background: 'var(--bg-alt)', maxWidth: 220 }}>
              <button type="button" onClick={() => ouvrir(d)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent-blue)', fontWeight: 700, fontSize: 13, cursor: 'pointer', textAlign: 'left' }}>
                {d.nom || 'Document signé'}
              </button>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>Document signé</div>
              {peutEcrire && (
                <Btn kind="danger" onClick={() => retirer(d)} disabled={busy} style={{ padding: '4px 10px', marginTop: 6 }}>Retirer</Btn>
              )}
            </div>
          ))}
        </div>
      )}
      {peutEcrire && (
        <label className="ha-stock-photo-btn" style={{ marginTop: 8, display: 'inline-flex' }}>
          {busy ? 'Envoi…' : (aDoc ? 'Remplacer le document signé' : 'Joindre le document signé')}
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,application/pdf,.pdf"
            disabled={busy}
            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) telecharger(file) }}
          />
        </label>
      )}
    </div>
  )
}

function DotationRh({ f, set, peutEcrireRemises, peutEcrireTailles, uid, maFiche }) {
  const { user } = useAuth()
  const dotation = dotationNormalisee(f.dotation)
  const tailles = taillesNormalisees(f.tailles, f.dotation)
  const [cats, setCats] = useState([])
  const [cmds, setCmds] = useState([])
  const [cmdErr, setCmdErr] = useState(null)
  const [cmdBusy, setCmdBusy] = useState(false)
  const [cmdForm, setCmdForm] = useState(null)

  useEffect(() => {
    if (!uid) return
    Promise.all([
      chargerCommandesVetements({ profileId: uid }),
      chargerCatalogueVetements(),
    ]).then(([commandes, catalogue]) => {
      setCmds(commandes)
      setCats(catalogue)
    }).catch(e => setCmdErr(e.message))
  }, [uid])

  const articlesCmd = useMemo(() => optionsArticlesCommande(cats), [cats])
  const parentsTaille = useMemo(() => {
    const fromCat = parentsVetements(cats)
    if (fromCat.length) return fromCat
    // Fallback si catalogue vide : clés historiques.
    return ['polo', 'tshirt', 'pull', 'veste', 'pantalon', 'chaussures'].map(k => ({
      id: k, cle_dotation: k, nom: lblTypeVetement(k),
    }))
  }, [cats])

  function majDotation(patch) {
    set('dotation', { ...dotation, ...patch })
  }

  function majTaille(type, val) {
    set('tailles', { ...tailles, [type]: val })
  }

  function majVetement(id, patch) {
    majDotation({
      vetements: dotation.vetements.map(v => (v.id === id ? { ...v, ...patch } : v)),
    })
  }

  function majBadgeInst(id, patch) {
    majDotation({
      badges_institution: dotation.badges_institution.map(b => (b.id === id ? { ...b, ...patch } : b)),
    })
  }

  function ouvrirCmd() {
    if (!articlesCmd.length) {
      setCmdErr('Aucun vêtement commandable. Configurez-les dans Stock → Vêtements.')
      return
    }
    const parent = cats.find(c => c.id === articlesCmd[0].v)
    const pref = parent?.cle_dotation ? tailles[parent.cle_dotation] : ''
    setCmdForm(formCommandeDepuisCatalogue(cats, articlesCmd[0].v, pref))
  }

  function changerArticleCmd(parentId) {
    const parent = cats.find(c => c.id === parentId)
    const pref = parent?.cle_dotation ? tailles[parent.cle_dotation] : ''
    setCmdForm(c => ({
      ...formCommandeDepuisCatalogue(cats, parentId, pref),
      notes: c?.notes || '',
      quantite: c?.quantite || 1,
    }))
  }

  function changerTailleCmd(taille) {
    const opts = optionsTaillePourParent(cats, cmdForm.catalogue_parent_id)
    const choix = opts.find(o => o.v === taille)
    setCmdForm(c => ({
      ...c,
      taille,
      catalogue_id: choix?.catalogue_id || c.catalogue_parent_id,
      prix_unitaire: choix?.prix ?? c.prix_unitaire,
    }))
  }

  async function envoyerCmd() {
    if (!cmdForm || cmdBusy) return
    setCmdBusy(true)
    setCmdErr(null)
    try {
      const row = await creerCommandeVetement({
        profile_id: uid,
        ...cmdForm,
        created_by: user?.id,
      })
      setCmds(c => [row, ...c])
      setCmdForm(null)
    } catch (e) {
      setCmdErr(e.message || 'Commande impossible.')
    }
    setCmdBusy(false)
  }

  const optsTailleCmd = cmdForm?.catalogue_parent_id
    ? optionsTaillePourParent(cats, cmdForm.catalogue_parent_id)
    : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card style={{ marginBottom: 0 }}>
        <Sec noMargin>Mes tailles</Sec>
        <p style={{ margin: '8px 0 10px', fontSize: 13, color: 'var(--text-muted)' }}>
          Encoder les tailles ne signifie pas qu’un vêtement a été remis. Les articles viennent du catalogue Logistique (Stock → Vêtements).
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: '0 12px' }}>
          {parentsTaille.map(p => {
            const cle = p.cle_dotation || p.id
            const opts = p.id && cats.length
              ? optionsTaillePourParent(cats, p.id).map(o => ({ v: o.v, l: o.l }))
              : TAILLES_STD
            const libre = ['pantalon', 'chaussures', 'autre'].includes(cle) && !(opts?.length > 0 && opts[0].catalogue_id !== p.id)
            // Si le catalogue a des variantes → select ; sinon select standard ou champ libre.
            const aVariantes = !!(p.id && cats.length && optionsTaillePourParent(cats, p.id).some(o => o.catalogue_id !== p.id))
            if (aVariantes || (!libre && opts.length)) {
              return (
                <Sel
                  key={cle}
                  label={p.nom || lblTypeVetement(cle)}
                  value={tailles[cle] || ''}
                  set={v => majTaille(cle, v)}
                  options={[{ v: '', l: '—' }, ...(aVariantes ? optionsTaillePourParent(cats, p.id) : TAILLES_STD)]}
                  disabled={!peutEcrireTailles}
                />
              )
            }
            return (
              <F
                key={cle}
                label={p.nom || lblTypeVetement(cle)}
                value={tailles[cle] || ''}
                set={v => majTaille(cle, v)}
                disabled={!peutEcrireTailles}
                placeholder={cle === 'chaussures' ? '42…' : 'Taille / coupe'}
              />
            )
          })}
        </div>
        {!peutEcrireTailles && (
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '8px 0 0' }}>
            Consultation seule.
          </p>
        )}
      </Card>

      <Card style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Sec noMargin>Commandes (payantes)</Sec>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(maFiche || peutEcrireRemises) && (
              <Btn kind="soft" onClick={ouvrirCmd}>+ Commander</Btn>
            )}
            <Link to="/app/rh/commandes-vetements" style={{ fontSize: 13.5, alignSelf: 'center' }}>
              Voir les commandes ›
            </Link>
          </div>
        </div>
        <p style={{ margin: '8px 0 10px', fontSize: 13, color: 'var(--text-muted)' }}>
          Les vêtements sont à la charge du volontaire. Articles et prix : catalogue Stock → Vêtements.
        </p>
        {cmdErr && <div style={{ color: '#A32D2D', fontSize: 13, marginBottom: 8 }}>{cmdErr}</div>}
        {cmdForm && (
          <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', marginBottom: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: '0 12px' }}>
              <Sel
                label="Article"
                value={cmdForm.catalogue_parent_id}
                set={changerArticleCmd}
                options={articlesCmd}
              />
              <Sel
                label="Taille"
                value={cmdForm.taille}
                set={changerTailleCmd}
                options={optsTailleCmd.length ? optsTailleCmd : [{ v: '', l: '—' }]}
              />
              <F label="Qté" type="number" value={cmdForm.quantite} set={v => setCmdForm(c => ({ ...c, quantite: v }))} />
              <F label="Prix u. (€)" type="number" value={cmdForm.prix_unitaire} set={v => setCmdForm(c => ({ ...c, prix_unitaire: v }))} />
            </div>
            <p style={{ fontSize: 13, margin: '8px 0' }}>
              Total : <strong>{fmtEuro((Number(cmdForm.prix_unitaire) || 0) * Math.max(1, Number(cmdForm.quantite) || 1))}</strong>
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn onClick={envoyerCmd} disabled={cmdBusy}>{cmdBusy ? 'Envoi…' : 'Envoyer'}</Btn>
              <Btn kind="soft" onClick={() => setCmdForm(null)} disabled={cmdBusy}>Fermer</Btn>
            </div>
          </div>
        )}
        {cmds.length === 0 ? (
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>Aucune commande pour cette fiche.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {cmds.slice(0, 8).map(c => {
              const pill = pillStatut(c.statut)
              return (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '6px 0', borderTop: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 13.5 }}>
                    <strong>{c.libelle || lblTypeVetement(c.type)}</strong>
                    {c.taille ? ` · ${c.taille}` : ''}
                    {c.quantite > 1 ? ` ×${c.quantite}` : ''}
                    {' · '}{fmtEuro(c.montant)}
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    {c.statut === 'demande' && (maFiche || peutEcrireRemises) && (
                      <Btn
                        kind="soft"
                        style={{ padding: '3px 8px' }}
                        onClick={async () => {
                          const res = await ouvrirPaiementBancontact(c.id)
                          if (!res.ok) setCmdErr(res.error || 'Paiement impossible.')
                        }}
                      >
                        Bancontact
                      </Btn>
                    )}
                    <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: pill.bg, color: pill.fg }}>
                      {lblStatutCommandeVetement(c.statut)}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Sec noMargin>Tenues remises</Sec>
          {peutEcrireRemises && (
            <Btn kind="soft" onClick={() => majDotation({ vetements: [...dotation.vetements, vetementVide()] })}>
              + Remise
            </Btn>
          )}
        </div>
        <p style={{ margin: '8px 0 10px', fontSize: 13, color: 'var(--text-muted)' }}>
          Uniquement les pièces déjà remises au volontaire (pas une simple taille).
        </p>
        {dotation.vetements.length === 0 && (
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>Aucune tenue remise.</div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {dotation.vetements.map(v => (
            <div key={v.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: '0 12px' }}>
                <Sel
                  label="Type"
                  value={v.type || 'autre'}
                  set={val => majVetement(v.id, { type: val })}
                  options={TYPES_VETEMENT}
                  disabled={!peutEcrireRemises}
                />
                <F label="Précision" value={v.libelle || ''} set={val => majVetement(v.id, { libelle: val })} disabled={!peutEcrireRemises} placeholder={lblTypeVetement(v.type)} />
                <F label="Taille" value={v.taille || ''} set={val => majVetement(v.id, { taille: val })} disabled={!peutEcrireRemises} placeholder="M / 42…" />
                <F label="Date de remise" type="date" value={v.date_remise || ''} set={val => majVetement(v.id, { date_remise: val })} disabled={!peutEcrireRemises} />
                <F label="Notes" value={v.notes || ''} set={val => majVetement(v.id, { notes: val })} disabled={!peutEcrireRemises} />
              </div>
              {v.origine === 'commande' && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>Issue d’une commande payante.</div>
              )}
              {peutEcrireRemises && (
                <Btn kind="danger" style={{ padding: '4px 10px', marginTop: 6 }} onClick={() => majDotation({ vetements: dotation.vetements.filter(x => x.id !== v.id) })}>
                  Retirer
                </Btn>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card style={{ marginBottom: 0 }}>
        <Sec>Badge nominatif ASBL</Sec>
        <Toggle
          label={dotation.badge_nominatif.recu ? 'Reçu' : 'Pas encore reçu'}
          on={!!dotation.badge_nominatif.recu}
          onClick={() => peutEcrireRemises && majDotation({
            badge_nominatif: { recu: !dotation.badge_nominatif.recu },
          })}
        />
      </Card>

      <Card style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Sec noMargin>Badges d’accès institution</Sec>
          {peutEcrireRemises && (
            <Btn kind="soft" onClick={() => majDotation({ badges_institution: [...dotation.badges_institution, badgeInstitutionVide()] })}>
              + Badge institution
            </Btn>
          )}
        </div>
        <p style={{ margin: '8px 0 10px', fontSize: 13, color: 'var(--text-muted)' }}>
          Badges d’accès remis pour une institution (hôpital, parking, etc.).
        </p>
        {dotation.badges_institution.length === 0 && (
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>Aucun badge institution.</div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {dotation.badges_institution.map(b => (
            <div key={b.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: '0 12px' }}>
                <F label="Institution" value={b.institution || ''} set={v => majBadgeInst(b.id, { institution: v })} disabled={!peutEcrireRemises} />
                <F label="N° badge" value={b.numero || ''} set={v => majBadgeInst(b.id, { numero: v })} disabled={!peutEcrireRemises} />
                <F label="Remis le" type="date" value={b.date_remise || ''} set={v => majBadgeInst(b.id, { date_remise: v })} disabled={!peutEcrireRemises} />
                <F label="Valable jusqu’au / retour" type="date" value={b.date_fin || ''} set={v => majBadgeInst(b.id, { date_fin: v })} disabled={!peutEcrireRemises} />
                <F label="Notes" value={b.notes || ''} set={v => majBadgeInst(b.id, { notes: v })} disabled={!peutEcrireRemises} />
              </div>
              {peutEcrireRemises && (
                <Btn kind="danger" style={{ padding: '4px 10px', marginTop: 6 }} onClick={() => majDotation({ badges_institution: dotation.badges_institution.filter(x => x.id !== b.id) })}>
                  Retirer
                </Btn>
              )}
            </div>
          ))}
        </div>
      </Card>
      {!peutEcrireRemises && (
        <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: 0 }}>
          Les remises et badges sont encodés par la RH. Vous pouvez enregistrer vos tailles et passer commande.
        </p>
      )}
    </div>
  )
}

function LivretCarte({ maFiche, onRecuperer, onImprimer }) {
  return (
    <article className="ha-fiche-auto">
      <div className="ha-fiche-auto-feuille" aria-hidden="true">
        <span>Bilan</span>
        <b>d’activité</b>
      </div>
      <div>
        <div className="ha-fiche-auto-titre">
          <strong>Bilan d’activité</strong>
          <span className="ha-fiche-pill">Auto</span>
        </div>
        <p>
          {maFiche
            ? 'Votre récapitulatif : souhaits (inscrits, réalisés, non réalisés) et DPS déjà passés. Le futur n’y figure pas.'
            : 'Récapitulatif souhaits / DPS du volontaire (passé uniquement). Il le récupère aussi sur sa propre fiche.'}
        </p>
        <div className="ha-fiche-actions">
          <button type="button" className="ha-fiche-contact" onClick={onRecuperer}>Récupérer</button>
          <button type="button" className="ha-fiche-livret" onClick={onImprimer}>Imprimer</button>
        </div>
      </div>
    </article>
  )
}

const DOCS_RH = [
  { v: 'fiche_adhesion', l: 'Fiche adhésion' },
  { v: 'convention_benevolat', l: 'Convention bénévolat' },
  { v: 'carte_identite', l: 'Carte d’identité' },
  { v: 'casier_judiciaire', l: 'Casier judiciaire' },
  { v: DOC_AUTORISATION_PHOTOS, l: 'Autorisation photos' },
  { v: DOC_AUTORISATION_DIFFUSION, l: 'Autorisation diffusion interne' },
  { v: 'permis', l: 'Permis de conduire' },
  { v: 'visa_atnup', l: 'Visa ATNUP' },
  { v: 'visa_infirmier', l: 'Visa infirmier' },
  { v: 'autre', l: 'Autre document' },
]
const BUCKET_RH = 'rh-documents'
const MIME_RH = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']

function DocumentsRh({ uid, fiche, peutEcrire, onFiche, onMsg }) {
  const [busy, setBusy] = useState(false)
  const [nomAutre, setNomAutre] = useState('')
  const docs = Array.isArray(fiche.documents) ? fiche.documents : []

  async function persister(liste, texte) {
    const nf = { ...fiche, documents: liste }
    onFiche(nf)
    const { error } = await supabase.from('profiles').update({ fiche: nf }).eq('id', uid)
    if (error) { onMsg({ t: error.message, ok: false }); return false }
    onMsg({ t: texte, ok: true })
    setTimeout(() => onMsg(null), 2500)
    return true
  }

  async function ajouter(type, file) {
    if (!file || !peutEcrire) return
    if (file.size > 15 * 1024 * 1024) { onMsg({ t: 'Document trop lourd (max 15 Mo).', ok: false }); return }
    if (file.type && !MIME_RH.includes(file.type)) { onMsg({ t: 'Format accepté : PDF, JPG ou PNG.', ok: false }); return }
    const nom = type === 'autre' ? (nomAutre.trim() || file.name) : (DOCS_RH.find(d => d.v === type)?.l || file.name)
    const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
    setBusy(true)
    const up = await supabase.storage.from(BUCKET_RH).upload(`${uid}/${id}.${ext}`, file, {
      upsert: false,
      contentType: file.type || undefined,
    })
    if (up.error) { setBusy(false); onMsg({ t: up.error.message, ok: false }); return }
    const doc = { id, type, nom, path: `${uid}/${id}.${ext}`, mime: file.type || '', taille: file.size, ajoute_le: new Date().toISOString() }
    const liste = [...docs, doc]
    let texte = 'Document enregistré.'
    let nfExtra = {}
    if (type === DOC_AUTORISATION_PHOTOS) {
      nfExtra = { autorisation_photos: true }
      texte = 'Document signé enregistré — autorisation photos active.'
    } else if (type === DOC_AUTORISATION_DIFFUSION) {
      nfExtra = { autorisation_diffusion_interne: true }
      texte = 'Document signé enregistré — autorisation diffusion active.'
    }
    if (Object.keys(nfExtra).length) {
      const nf = { ...fiche, documents: liste, ...nfExtra }
      onFiche(nf)
      const { error } = await supabase.from('profiles').update({ fiche: nf }).eq('id', uid)
      setBusy(false)
      if (error) { onMsg({ t: error.message, ok: false }); return }
      onMsg({ t: texte, ok: true })
      setTimeout(() => onMsg(null), 2500)
      if (type === 'autre') setNomAutre('')
      return
    }
    const ok = await persister(liste, texte)
    setBusy(false)
    if (ok && type === 'autre') setNomAutre('')
  }

  async function ouvrir(doc) {
    const { data, error } = await supabase.storage.from(BUCKET_RH).createSignedUrl(doc.path, 3600)
    if (error || !data?.signedUrl) { onMsg({ t: error?.message || 'Ouverture impossible.', ok: false }); return }
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  async function retirer(doc) {
    if (!peutEcrire || !confirm(`Retirer ${doc.nom || 'ce document'} ?`)) return
    setBusy(true)
    await supabase.storage.from(BUCKET_RH).remove([doc.path])
    await persister(docs.filter(d => d.id !== doc.id), 'Document retiré.')
    setBusy(false)
  }

  return (
    <Card style={{ marginBottom: 14 }}>
      <Sec>Documents du volontaire</Sec>
      <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
        Fiche d’adhésion, convention de bénévolat, carte d’identité, casier, autorisation photos, visas… PDF ou photo, 15 Mo max.
      </p>
      {!peutEcrire && <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Consultation seule.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {DOCS_RH.map(type => {
          const lignes = docs.filter(d => d.type === type.v)
          return (
            <div key={type.v} style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--heading)', marginBottom: 8 }}>{type.l}</div>
              {lignes.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>Aucun fichier.</div>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {lignes.map(d => (
                <div key={d.id} style={{ width: 160, border: '1px solid var(--border)', borderRadius: 12, padding: 10, background: 'var(--bg-alt)' }}>
                  <button type="button" onClick={() => ouvrir(d)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent-blue)', fontWeight: 700, fontSize: 13, cursor: 'pointer', textAlign: 'left' }}>
                    {d.nom || type.l}
                  </button>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>{type.l}</div>
                  {peutEcrire && <Btn kind="danger" onClick={() => retirer(d)} disabled={busy} style={{ padding: '4px 10px', marginTop: 8 }}>Retirer</Btn>}
                </div>
              ))}
              </div>
              {peutEcrire && type.v === 'autre' && (
                <F label="Nom du document" value={nomAutre} set={setNomAutre} placeholder="Attestation, diplôme…" />
              )}
              {peutEcrire && (
                <label className="ha-stock-photo-btn">
                  {busy ? 'Envoi…' : 'Téléverser'}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf,.pdf" disabled={busy}
                    onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) ajouter(type.v, file) }} />
                </label>
              )}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function RolesAsblLecture({ roles }) {
  const labels = libellesRolesAsblPropres(roles)
  if (!labels.length) return null
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
      {labels.map((l, i) => (
        <span key={i} style={{ padding:'6px 12px', borderRadius:99, background:'var(--bg-alt)', border:'1px solid var(--border)', fontSize:13, color:'var(--text-2)' }}>{l}</span>
      ))}
    </div>
  )
}

function CurseurOuiNon({ on, onChange }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:8, flexShrink:0 }}>
      <span style={{ fontSize:13, fontWeight: on ? 400 : 700, color: on ? 'var(--text-muted)' : 'var(--text)' }}>Non</span>
      <button type="button" role="switch" aria-checked={on} aria-label={on ? 'Oui' : 'Non'} onClick={() => onChange(!on)}
        style={{ width:42, height:24, borderRadius:99, border:'none', cursor:'pointer', background:on?'#3B6D11':'var(--border)', position:'relative' }}>
        <span style={{ position:'absolute', top:2, left:on?20:2, width:20, height:20, borderRadius:99, background:'#fff', transition:'left .15s' }} />
      </button>
      <span style={{ fontSize:13, fontWeight: on ? 700 : 400, color: on ? 'var(--text)' : 'var(--text-muted)' }}>Oui</span>
    </div>
  )
}

function EditeurRolesAsbl({ particulier, onParticulier, roles, onToggleRang, equipeOuverte, setEquipeOuverte }) {
  const selection = rolesAsblSpecifiques(roles)
  return (
    <>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, marginBottom: particulier ? 14 : 0, flexWrap:'wrap' }}>
        <div style={{ fontSize:13.5, color:'var(--text)', flex:1, minWidth:180 }}>
          Est-ce que le volontaire a un rôle dans l’ASBL ?
        </div>
        <CurseurOuiNon on={particulier} onChange={onParticulier} />
      </div>
      {particulier && (
        <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
          <div style={{ fontSize:12, color:'var(--text-muted)' }}>
            Cliquez une équipe, puis le rang. Plusieurs équipes possibles.
          </div>
          {EQUIPES_ASBL.map(eq => {
            const rangs = rangsDeLequipe(eq)
            const choisis = rangs.filter(r => selection.includes(r.v))
            const ouverte = equipeOuverte === eq.v
            return (
              <div key={eq.v} style={{ border:`1.5px solid ${choisis.length ? 'var(--accent)' : 'var(--border)'}`, borderRadius:10, overflow:'hidden', background:'var(--card)' }}>
                <button type="button" onClick={() => setEquipeOuverte(ouverte ? null : eq.v)}
                  style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'space-between', gap:10, padding:'10px 12px', border:'none', background: choisis.length ? 'var(--bg-alt)' : 'transparent', cursor:'pointer', fontFamily:'inherit', textAlign:'left' }}>
                  <span style={{ fontSize:13.5, fontWeight:700, color:'var(--heading)' }}>{eq.l}</span>
                  <span style={{ fontSize:12, color: choisis.length ? 'var(--accent)' : 'var(--text-faint)', fontWeight:600 }}>
                    {choisis.length ? '✓ ' + choisis.map(r => r.l).join(' · ') : (ouverte ? '▴' : '▾')}
                  </span>
                </button>
                {ouverte && (
                  <div style={{ padding:'10px 12px 12px', borderTop:'1px solid var(--border)', display:'flex', flexWrap:'wrap', gap:8 }}>
                    {rangs.map(r => {
                      const on = selection.includes(r.v)
                      return (
                        <button key={r.v} type="button" onClick={() => onToggleRang(r.v)}
                          style={{ padding:'7px 12px', borderRadius:99, border:`1.5px solid ${on?'var(--accent)':'var(--border)'}`, background:on?'var(--accent)':'var(--card)', color:on?'#fff':'var(--text-2)', fontSize:13, fontWeight:600, cursor:'pointer' }}>
                          {on ? '✓ ' : ''}{r.l}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

function ReadPills({ options, selected, vide }) {
  const sel = (selected||[]).map(v => options.find(o=>o.v===v)?.l || v)
  if (sel.length===0) return <div style={{ fontSize:13, color:'var(--text-muted)' }}>{vide}</div>
  return <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>{sel.map((l,i)=><span key={i} style={{ padding:'6px 12px', borderRadius:99, background:'var(--bg-alt)', border:'1px solid var(--border)', fontSize:13, color:'var(--text-2)' }}>{l}</span>)}</div>
}
function Chips({ options, selected, onToggle }) {
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
      {options.map(o => {
        const on = selected.includes(o.v)
        return (
          <button key={o.v} type="button" onClick={()=>onToggle(o.v)} style={{ padding:'7px 12px', borderRadius:99, border:`1.5px solid ${on?'var(--accent)':'var(--border)'}`, background:on?'var(--accent)':'var(--card)', color:on?'#fff':'var(--text-2)', fontSize:13, fontWeight:600, cursor:'pointer' }}>{on?'✓ ':''}{o.l}</button>
        )
      })}
    </div>
  )
}
function Toggle({ label, on, onClick }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
      <button type="button" onClick={onClick} style={{ width:42, height:24, borderRadius:99, border:'none', cursor:'pointer', background:on?'#3B6D11':'var(--border)', position:'relative' }}>
        <span style={{ position:'absolute', top:2, left:on?20:2, width:20, height:20, borderRadius:99, background:'#fff', transition:'left .15s' }} />
      </button>
      <span style={{ fontSize:13.5, color:'var(--text)' }}>{label}</span>
    </div>
  )
}
function Sec({ children, noMargin }) { return <div style={{ fontSize:13, fontWeight:700, color:'var(--heading)', marginBottom: noMargin?0:10 }}>{children}</div> }

function fonctionDe(f) {
  const q = (f?.qualifications || []).find(c => c !== 'autre') || f?.qualifications?.[0]
  return QUALIFS.find(x => x.v === q)?.l || ''
}

function Stat({ label, valeur }) {
  return (
    <div className="ha-fiche-stat">
      <strong>{valeur}</strong>
      <span>{label}</span>
    </div>
  )
}

const CSS_FICHE = `
.ha-fiche-head, .ha-fiche-bloc, .ha-fiche-nav, .ha-fiche-carte {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 16px;
}
.ha-fiche-head { display: flex; justify-content: space-between; gap: 16px; padding: 14px 16px; margin-bottom: 12px; align-items: flex-start; }
.ha-fiche-ident { display: flex; gap: 14px; min-width: 0; }
.ha-fiche-avatar {
  width: 52px; height: 52px; border-radius: 50%; overflow: hidden; flex: none;
  display: grid; place-items: center; background: var(--accent); color: #fff; font-weight: 700;
}
.ha-fiche-avatar.is-lg { width: 112px; height: 112px; font-size: 28px; margin: 0 auto 8px; }
.ha-fiche-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ha-fiche-retour { border: none; background: none; padding: 0; color: var(--accent); font-weight: 700; cursor: pointer; font: inherit; font-size: 12.5px; }
.ha-fiche-head h1 { margin: 2px 0 6px; font-size: 1.35rem; color: var(--heading); line-height: 1.15; }
.ha-fiche-head h1 span { font-weight: 800; }
.ha-fiche-pills { display: flex; flex-wrap: wrap; gap: 6px; }
.ha-fiche-pill { border-radius: 999px; padding: 2px 8px; font-size: 11px; font-weight: 700; background: #E6F1FB; color: #185FA5; }
.ha-fiche-pill.is-ok { background: #E7F6EE; color: #1E7A45; }
.ha-fiche-pill.is-attente { background: #FFF4E8; color: #C26A12; }
.ha-fiche-pill.is-muted { background: var(--bg-alt); color: var(--text-muted); }
.ha-fiche-complet { display: flex; align-items: center; gap: 8px; margin-top: 8px; border: none; background: none; padding: 0; color: var(--text-muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.ha-fiche-barre { width: 120px; height: 6px; border-radius: 99px; background: var(--bg-alt); overflow: hidden; display: inline-block; }
.ha-fiche-barre i { display: block; height: 100%; background: var(--accent); }
.ha-fiche-manques { margin: 6px 0 0; padding-left: 18px; color: var(--text-2); font-size: 12.5px; }
.ha-fiche-auto { display: flex; gap: 14px; align-items: center; padding: 12px; margin-bottom: 14px; border: 1px solid var(--border); border-radius: 14px; background: var(--bg-alt); }
.ha-fiche-auto-feuille { width: 72px; height: 92px; flex: none; border-radius: 6px; background: #fff; border: 1px solid var(--border); box-shadow: 0 1px 2px rgba(14,74,90,.08); display: flex; flex-direction: column; justify-content: flex-end; padding: 8px; color: #0E4A5A; }
.ha-fiche-auto-feuille span { font-size: 10px; letter-spacing: .04em; text-transform: uppercase; }
.ha-fiche-auto-feuille b { font-size: 12px; line-height: 1.15; }
.ha-fiche-auto-titre { display: flex; align-items: center; gap: 8px; }
.ha-fiche-auto-titre strong { color: var(--heading); font-size: 15px; }
.ha-fiche-auto p { margin: 4px 0 8px; color: var(--text-muted); font-size: 13px; line-height: 1.4; }
.ha-fiche-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.ha-fiche-livret, .ha-fiche-contact, .ha-fiche-vide-carte button {
  border-radius: 10px; padding: 8px 12px; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; text-decoration: none;
}
.ha-fiche-livret, .ha-fiche-vide-carte button { border: 1px solid var(--border); background: var(--card); color: var(--heading); }
.ha-fiche-contact { background: var(--accent); color: #fff; border: none; }
.ha-fiche-onglets {
  display: flex; gap: 2px; flex-wrap: nowrap; align-items: flex-end;
  overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch;
  border-bottom: 1px solid var(--border); margin: 0 0 12px; padding: 0 2px 0 0;
  scrollbar-width: thin;
}
.ha-fiche-onglets button {
  flex: 0 0 auto; border: none; background: transparent; color: var(--text-muted);
  font: inherit; font-weight: 700; font-size: 13.5px; line-height: 1.2;
  padding: 8px 12px 10px; border-bottom: 2px solid transparent; cursor: pointer;
  white-space: nowrap; position: relative; z-index: 0;
}
.ha-fiche-onglets button.is-on {
  color: var(--accent-blue); border-bottom-color: var(--accent); z-index: 1;
}
.ha-fiche-info { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 12px; align-items: start; position: relative; z-index: 1; }
.ha-fiche-panneau { min-width: 0; display: flex; flex-direction: column; gap: 0; }
.ha-fiche-grille { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 4px 20px; }
.ha-main-fond .ha-fiche-head,
.ha-main-fond .ha-fiche-bloc,
.ha-main-fond .ha-fiche-nav,
.ha-main-fond .ha-fiche-carte.ha-carte {
  background: var(--card);
  box-shadow: 0 8px 28px rgba(15, 23, 42, .10);
}
.ha-fiche-nav { padding: 14px; display: flex; flex-direction: column; gap: 6px; position: sticky; top: 8px; }
.ha-fiche-nav button, .ha-fiche-photo { border: none; background: transparent; text-align: left; font: inherit; font-size: 13.5px; font-weight: 650; color: var(--text-2); padding: 8px 10px; border-radius: 8px; cursor: pointer; }
.ha-fiche-nav button.is-on { background: #E6F1FB; color: #185FA5; }
.ha-fiche-photo { text-align: center; color: var(--accent); margin-bottom: 6px; }
.ha-fiche-panneau .ha-field label,
.ha-fiche-panneau label,
.ha-fiche-carte label {
  color: var(--heading) !important;
  font-weight: 650;
  opacity: 1;
}
.ha-fiche-panneau input,
.ha-fiche-panneau select,
.ha-fiche-carte input,
.ha-fiche-carte select {
  background: var(--surface, #fff) !important;
  color: var(--text) !important;
  border-color: var(--border) !important;
}
.ha-fiche-bloc { padding: 14px; }
.ha-fiche-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.ha-fiche-stat { background: var(--bg-alt); border-radius: 12px; padding: 12px 14px; }
.ha-fiche-stat strong { display: block; font-size: 1.6rem; color: var(--heading); font-variant-numeric: tabular-nums; }
.ha-fiche-stat span { color: var(--text-muted); font-size: 12.5px; }
.ha-fiche-outils { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.ha-fiche-outils select, .ha-fiche-outils input { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; color: var(--text); font: inherit; font-size: 13px; padding: 7px 10px; }
.ha-fiche-outils input { margin-left: auto; min-width: min(220px, 70vw); }
.ha-fiche-table-wrap { overflow: auto; }
.ha-fiche-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 560px; }
.ha-fiche-table th { text-align: left; font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: var(--text-muted); padding: 8px 10px; border-bottom: 1px solid var(--border); }
.ha-fiche-table td { padding: 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
.ha-fiche-table a { color: var(--accent-blue); font-weight: 700; text-decoration: none; }
.ha-fiche-lieu { display: block; color: var(--text-muted); font-size: 12px; font-weight: 500; }
.ha-fiche-statut { border-radius: 999px; padding: 2px 8px; font-size: 11.5px; font-weight: 700; }
.ha-fiche-statut.is-principale { background: #E7F6EE; color: #1E7A45; }
.ha-fiche-statut.is-secondaire { background: #F3E8FF; color: #6D28D9; }
.ha-fiche-statut.is-bientot { background: #FFF4E8; color: #C26A12; }
.ha-fiche-statut.is-expiree { background: #FDECEC; color: #A32D2D; }
.ha-fiche-vide { margin: 0; color: var(--text-muted); font-size: 13px; }
.ha-fiche-vide-carte { margin: 8px auto; max-width: 360px; text-align: center; padding: 28px 16px; }
.ha-fiche-vide-carte strong { display: block; color: var(--heading); margin-bottom: 4px; }
.ha-fiche-vide-carte p { margin: 0 0 12px; color: var(--text-muted); font-size: 13px; }
[data-theme="dark"] .ha-fiche-auto-feuille { background: var(--card); color: var(--heading); }
[data-theme="dark"] .ha-fiche-pill, [data-theme="dark"] .ha-fiche-nav button.is-on { background: rgba(24,95,165,.28); color: #8EBFEE; }
[data-theme="dark"] .ha-fiche-pill.is-ok, [data-theme="dark"] .ha-fiche-statut.is-principale { background: rgba(46,155,87,.22); color: #8ED7A8; }
[data-theme="dark"] .ha-fiche-pill.is-attente, [data-theme="dark"] .ha-fiche-statut.is-bientot { background: rgba(186,117,23,.2); color: #F0C36A; }
[data-theme="dark"] .ha-fiche-statut.is-secondaire { background: rgba(109,40,217,.22); color: #D6BCFA; }
[data-theme="dark"] .ha-fiche-statut.is-expiree { background: rgba(163,45,45,.2); color: #F0A0A0; }
[data-theme="dark"] .ha-fiche-onglets button.is-on, [data-theme="dark"] .ha-fiche-table a { color: var(--heading); }
@media (max-width: 800px) {
  .ha-fiche-head, .ha-fiche-info { display: block; }
  .ha-fiche-stats { grid-template-columns: 1fr 1fr; }
  .ha-fiche-actions { margin-top: 10px; }
  .ha-fiche-auto { align-items: flex-start; }
  .ha-fiche-nav { margin-bottom: 12px; }
  .ha-fiche-outils input { margin-left: 0; width: 100%; }
}
`
