// Listes de référence de la fiche volontaire.

export const QUALIFS = [
  { v:'ambulancier', l:'Ambulancier(ère)' },
  { v:'infirmier',   l:'Infirmier(ère)' },
  { v:'medecin',     l:'Médecin' },
  { v:'kine',        l:'Kiné' },
  { v:'psychologue', l:'Psychologue' },
  { v:'secouriste',  l:'Secouriste' },
  { v:'chauffeur',   l:'Chauffeur' },
  { v:'autre',       l:'Autre' },
]

/** Non médical : secouriste puis chauffeur (le chip Chauffeur reste explicite sans sélection). */
const QUALS_FICHE_NON_MED = ['secouriste', 'chauffeur']

export function qualifsPourType(type) {
  if (type === 'non_medical') return QUALIFS.filter(q => QUALS_FICHE_NON_MED.includes(q.v))
  return QUALIFS.filter(q => q.v !== 'secouriste')
}

/** En changeant de type, on retire les quals qui n’appartiennent plus à la liste. */
export function qualificationsCompatibles(type, qs) {
  const list = Array.isArray(qs) ? qs : []
  if (type === 'non_medical') return list.filter(q => q === 'secouriste' || q === 'chauffeur')
  if (type === 'medical') return list.filter(q => q !== 'secouriste')
  return list
}

export const ROLES_MISSION = [
  ...QUALIFS,
  { v:'volontaire_non_medical', l:'Volontaire non médical' },
  { v:'formation', l:'Formation' },
]

export const lblRoleMission = v => ROLES_MISSION.find(r => r.v === v)?.l || v

/** Identités de compte (profiles.role). Pas les qualifications. */
export const ROLES_COMPTE = [
  { v:'admin',                    l:'Administrateur' },
  { v:'president',                l:'Président' },
  { v:'coordinateur',             l:'Coordinateur' },
  { v:'tresorier',                l:'Trésorier' },
  { v:'secretaire',               l:'Secrétaire' },
  { v:'volontaire_medical',       l:'Volontaire médical' },
  { v:'volontaire_non_medical',   l:'Volontaire non médical' },
]
export const lblRoleCompte = v => ROLES_COMPTE.find(r => r.v === v)?.l || v

const ROLES_PROFIL_MEDICAUX = ['volontaire_medical', 'medecin', 'infirmier', 'ambulancier_bleu', 'ambulancier_gris']
const QUALS_MEDICALES = ['ambulancier', 'infirmier', 'medecin']
const ROLES_MISSION_NON_MED = [
  'volontaire_non_medical', 'chauffeur', 'secouriste', 'kine', 'psychologue', 'autre',
]

/** Infirmier, médecin, ambulancier (y compris dual infi+ambu). Chauffeur / secouriste / VNM : non.
 *  Le rôle sur CETTE mission prime : un VNM reste non médical même si sa fiche est médicale. */
export function personneEstMedicale(p = {}) {
  const role = p.role || p.profiles?.role
  const fiche = p.fiche || p.profiles?.fiche
  const rm = p.role_mission
  if (fiche?.type_benevole === 'non_medical') return false
  if (ROLES_MISSION_NON_MED.includes(rm)) return false
  if (QUALS_MEDICALES.includes(rm)) return true
  if (ROLES_PROFIL_MEDICAUX.includes(role)) return true
  if (fiche?.type_benevole === 'medical') return true
  const qs = Array.isArray(fiche?.qualifications) ? fiche.qualifications : []
  return qs.some(q => QUALS_MEDICALES.includes(q))
}

/** L’équipage affecté à ce vecteur a-t-il au moins un médical ? (pas les rôles requis, l’affectation réelle.) */
export function vecteurAEquipageMedical(membres) {
  return (membres || []).some(e => personneEstMedicale(e))
}

/** Qualifications utiles en mission, d’après la fiche (pas de saisie à la dispo). */
export function qualsImplicites(role, fiche) {
  const qs = new Set(fiche?.qualifications || [])
  if (['ambulancier_bleu', 'ambulancier_gris'].includes(role)) qs.add('ambulancier')
  if (role === 'infirmier') qs.add('infirmier')
  if (role === 'medecin') qs.add('medecin')
  if (role === 'volontaire_non_medical' || fiche?.type_benevole === 'non_medical' || qs.has('secouriste')) {
    qs.add('volontaire_non_medical')
  }
  if (selectionMedicaleActive(fiche?.permis)) qs.add('chauffeur')
  return [...qs]
}

/** Vrai si la case « Sélection médicale » est enregistrée. */
export function selectionMedicaleActive(permis) {
  const v = permis?.selection_medicale
  return v === true || v === 'true' || v === 't' || v === 1 || v === '1'
}

/**
 * Coche Chauffeur dès que la sélection médicale est encodée.
 * retirerSiSans : quand on décoche la sélection, Chauffeur part avec elle.
 */
export function qualificationsAvecSelection(qualifications, permis, retirerSiSans = false) {
  const qs = new Set(Array.isArray(qualifications) ? qualifications : [])
  if (selectionMedicaleActive(permis)) qs.add('chauffeur')
  else if (retirerSiSans) qs.delete('chauffeur')
  return [...qs]
}

/** Pour l’équipage : dire explicitement si la personne conduit ou non. */
export function mentionChauffeur(quals) {
  const q = quals || []
  if (q.includes('chauffeur')) return 'Chauffeur'
  if (q.includes('ambulancier') || q.includes('infirmier')) return 'Pas chauffeur'
  return ''
}

export function teinteDepuisQuals(qs) {
  const list = qs || []
  const ambu = list.includes('ambulancier')
  const infi = list.includes('infirmier')
  if (ambu && infi) return 'dual'
  if (infi) return 'infi'
  if (ambu) return 'ambu'
  if (list.includes('volontaire_non_medical') || list.includes('secouriste')) return 'nonmed'
  return 'autre'
}

export function teinteDispo(role, fiche) {
  return teinteDepuisQuals(qualsImplicites(role, fiche))
}

export const EQUIPAGE_DEFAUT = ['ambulancier', 'infirmier']

/** Si rien n’est coché : ambulancier + infirmier. Si chauffeur seul est coché, on ne rajoute pas le défaut. */
export function rolesRequisEffectifs(requis) {
  return (requis && requis.length) ? requis : EQUIPAGE_DEFAUT
}

/** Rôles d’un vecteur. Tableau présent (même vide) = ce véhicule ; sinon repli mission puis défaut. */
export function rolesRequisVecteur(vecteur, missionRolesRequis) {
  if (Array.isArray(vecteur?.roles_requis)) return rolesRequisEffectifs(vecteur.roles_requis)
  return rolesRequisEffectifs(missionRolesRequis)
}

/** Concaténation par vecteur : deux véhicules infi+ambu = deux infi + deux ambu, pas 1+1. */
export function rolesRequisTousVecteurs(mission) {
  const vecteurs = mission?.vecteurs || []
  if (!vecteurs.length) return rolesRequisEffectifs(mission?.roles_requis)
  return vecteurs.flatMap(v => rolesRequisVecteur(v, mission?.roles_requis))
}

/** Retranche `couverts` de `requis` en tenant compte des doublons (un rôle par occurrence). */
export function rolesManquantsMultiset(requis, couverts) {
  const used = [...(couverts || [])]
  const out = []
  for (const r of requis || []) {
    const i = used.indexOf(r)
    if (i >= 0) used.splice(i, 1)
    else out.push(r)
  }
  return out
}

export function countRole(roles, role) {
  return (roles || []).filter(r => r === role).length
}

/** Remplace le nombre d’occurrences d’un rôle (ambulanciers : 0, 1 ou 2). */
export function withRoleCount(roles, role, n) {
  const rest = (roles || []).filter(r => r !== role)
  const max = role === 'ambulancier' ? 2 : 1
  const k = Math.max(0, Math.min(max, Number(n) || 0))
  return [...rest, ...Array.from({ length: k }, () => role)]
}

function qualsDunePersonne(p) {
  if (!p) return []
  if (Array.isArray(p.quals) && p.quals.length) return p.quals
  return qualsImplicites(p.role || p.profiles?.role, p.fiche || p.profiles?.fiche)
}

/**
 * Couverture agrégée d’une mission : chaque vecteur est pourvu par son équipage,
 * puis les personnes restantes (sans vecteur, ou seulement dispo) comblent les trous
 * une seule fois. Un infi+ambu n’occupe qu’un côté, sur un seul vecteur.
 */
export function couvertureMission(mission, equipe = [], extras = []) {
  const vecteurs = (mission?.vecteurs || []).length
    ? mission.vecteurs
    : [{ id: null, roles_requis: mission?.roles_requis }]
  const used = new Set()
  const requisAll = []
  const couvertsAll = []

  for (const v of vecteurs) {
    const need = rolesRequisVecteur(v, mission?.roles_requis)
    requisAll.push(...need)
    const membres = v.id ? equipe.filter(e => e.vecteur_id === v.id) : equipe
    for (const e of membres) if (e.user_id) used.add(e.user_id)
    const missing = rolesEncoreManquants(need, membres.map(e => ({ quals: qualsDunePersonne(e) })))
    couvertsAll.push(...rolesManquantsMultiset(need, missing))
  }

  let remaining = rolesManquantsMultiset(requisAll, couvertsAll)
  const seen = new Set(used)
  const pool = []
  for (const e of equipe) {
    if (!e.user_id || seen.has(e.user_id)) continue
    seen.add(e.user_id)
    pool.push({ user_id: e.user_id, quals: qualsDunePersonne(e) })
  }
  for (const p of extras) {
    const uid = p.user_id
    if (uid && seen.has(uid)) continue
    if (uid) seen.add(uid)
    pool.push({ user_id: uid, quals: qualsDunePersonne(p) })
  }
  const dejaGreedy = []
  for (const p of pool) {
    if (!remaining.length) break
    const quals = p.quals || []
    let role = roleSuggere(quals, remaining, dejaGreedy)
    if (!role || !remaining.includes(role) || !quals.includes(role)) {
      role = remaining.find(r => quals.includes(r)) || ''
    }
    if (!role) continue
    remaining = remaining.slice()
    remaining.splice(remaining.indexOf(role), 1)
    couvertsAll.push(role)
    dejaGreedy.push(role)
    if (p.user_id) used.add(p.user_id)
  }
  return { requis: requisAll, couverts: couvertsAll, utilises: [...used] }
}

/** Rôle proposé à l’affectation : un infi+ambu va du côté le moins déjà pourvu. */
export function roleSuggere(quals, requis, rolesDeja) {
  const q = quals || []
  const need = rolesRequisEffectifs(requis)
  const deja = rolesDeja || []
  const dual = q.includes('ambulancier') && q.includes('infirmier')
  const nInfi = deja.filter(r => r === 'infirmier').length
  const nAmbu = deja.filter(r => r === 'ambulancier').length
  const needI = need.includes('infirmier')
  const needA = need.includes('ambulancier')
  if (dual && needI && needA) return nInfi <= nAmbu ? 'infirmier' : 'ambulancier'
  if (dual && needI) return 'infirmier'
  if (dual && needA) return 'ambulancier'
  for (const r of need) if (q.includes(r)) return r
  if (q.includes('infirmier')) return 'infirmier'
  if (q.includes('ambulancier')) return 'ambulancier'
  return q[0] || ''
}

const UN = {
  ambulancier: 'un ambulancier(ère)',
  infirmier: 'un infirmier(ère)',
  chauffeur: 'un chauffeur',
  medecin: 'un médecin',
  kine: 'un kiné',
  psychologue: 'un psychologue',
  volontaire_non_medical: 'un volontaire non médical',
  secouriste: 'un secouriste',
  autre: 'un volontaire',
}

const PLURIEL = {
  ambulancier: 'ambulanciers(ères)',
  infirmier: 'infirmiers(ères)',
  chauffeur: 'chauffeurs',
  medecin: 'médecins',
  kine: 'kinés',
  psychologue: 'psychologues',
  volontaire_non_medical: 'volontaires non médicaux',
  secouriste: 'secouristes',
  autre: 'volontaires',
}

const NOMBRE = { 2: 'deux', 3: 'trois', 4: 'quatre', 5: 'cinq' }

function bitManque(c, n) {
  if (n <= 1) return UN[c] || ('un ' + String(c).replace(/_/g, ' '))
  const qte = NOMBRE[n] || String(n)
  return qte + ' ' + (PLURIEL[c] || String(c).replace(/_/g, ' '))
}

export function phraseIlManque(codes) {
  if (!codes?.length) return ''
  const order = []
  const n = Object.create(null)
  for (const c of codes) {
    if (!n[c]) { order.push(c); n[c] = 0 }
    n[c]++
  }
  const bits = order.map(c => bitManque(c, n[c]))
  if (bits.length === 1) return 'il manque ' + bits[0]
  if (bits.length === 2) return 'il manque ' + bits[0] + ' et ' + bits[1]
  return 'il manque ' + bits.slice(0, -1).join(', ') + ' et ' + bits[bits.length - 1]
}

/**
 * Rôles encore manquants après affectés ∪ personnes dispo.
 * Un infi+ambu ne remplit qu’un côté (le plus rare). Les doublons (2 ambulanciers) sont conservés.
 */
export function rolesEncoreManquants(requis, personnes) {
  const need = rolesRequisEffectifs(requis)
  let remaining = [...need]
  const deja = []
  for (const p of personnes || []) {
    if (!remaining.length) break
    const quals = p.quals || []
    let role = roleSuggere(quals, remaining, deja)
    if (!role || !remaining.includes(role) || !quals.includes(role)) {
      role = remaining.find(r => quals.includes(r)) || ''
    }
    if (!role) continue
    remaining = rolesManquantsMultiset(remaining, [role])
    deja.push(role)
  }
  return remaining
}

/** Chauffeur dès que la sélection médicale est cochée, ou si la qualification est déjà sur la fiche. */
export function estChauffeurFiche(role, fiche) {
  return qualsImplicites(role, fiche).includes('chauffeur')
}

export function libelleQualsImplicites(role, fiche) {
  const qs = qualsImplicites(role, fiche)
  if (!qs.length) return ''
  const dual = qs.includes('ambulancier') && qs.includes('infirmier')
  const rest = qs.filter(q => q !== 'ambulancier' && q !== 'infirmier')
  const head = dual
    ? (lblRoleMission('infirmier') + ' / ' + lblRoleMission('ambulancier'))
    : qs.filter(q => q === 'ambulancier' || q === 'infirmier').map(lblRoleMission).join(' · ')
  const tail = rest.map(lblRoleMission).join(' · ')
  return [head, tail].filter(Boolean).join(' · ')
}

export const ROLES_ASBL = [
  { v:'president',                    l:'Président' },
  { v:'vice_president',               l:'Vice-président' },
  { v:'tresorier',                    l:'Trésorier' },
  { v:'tresorier_adjoint',            l:'Trésorier adjoint' },
  { v:'resp_logistique',             l:'Responsable logistique' },
  { v:'resp_logistique_adjoint',     l:'Adjoint logistique' },
  { v:'coord_transport',             l:'Coordinateur transport' },
  { v:'coord_transport_adjoint',     l:'Adjoint coordinateur transport' },
  { v:'coord_medical',               l:'Coordinateur médical' },
  { v:'coord_medical_adjoint',       l:'Adjoint coordinateur médical' },
  { v:'coordinateur_medical',        l:'Coordinateur médical' },
  { v:'recolteur_souhait',           l:'Récolteur de souhait' },
  { v:'coord_benevoles',             l:'Coordinateur bénévoles' },
  { v:'coord_benevoles_adjoint',     l:'Adjoint coordinateur bénévoles' },
  { v:'relations_publiques',         l:'Relations publiques' },
  { v:'relations_publiques_adjoint', l:'Adjoint relations publiques' },
  { v:'photographe',                 l:'Photographe' },
  { v:'resp_informatique',           l:'Coordinateur informatique' },
  { v:'resp_informatique_adjoint',   l:'Coordinateur informatique adjoint' },
  { v:'resp_dps',                    l:'Responsable DPS' },
  { v:'resp_dps_adjoint',            l:'Adjoint responsable DPS' },
  { v:'administrateur_asbl',         l:"Administrateur de l'ASBL" },
]

/** Alias historique : même siège que coord_medical. */
const ALIAS_ROLE_ASBL = { coordinateur_medical: 'coord_medical' }

const RANG_PAR_ROLE = {
  president: 'Président',
  vice_president: 'Vice-président',
  resp_informatique: 'Coordinateur',
}

/**
 * Équipes ASBL (fiche.roles_asbl). Mêmes sièges que EQUIPES_ACCES, sans « simple volontaire ».
 * Les rangs (responsable / adjoint, président / vice-président) ne s’affichent qu’après clic.
 */
export const EQUIPES_ASBL = [
  { v:'presidence',    l:'Présidence',                 roles:['president','vice_president'] },
  { v:'benevoles',     l:'Coordination',               roles:['coord_benevoles','coord_benevoles_adjoint'] },
  { v:'logistique',    l:'Logistique',                 roles:['resp_logistique','resp_logistique_adjoint'] },
  { v:'transport',     l:'Transport',                  roles:['coord_transport','coord_transport_adjoint'] },
  { v:'medical',       l:'Coordination médicale',      roles:['coord_medical','coord_medical_adjoint','coordinateur_medical'] },
  { v:'tresorerie',    l:'Trésorerie',                 roles:['tresorier','tresorier_adjoint'] },
  { v:'informatique',  l:'Informatique',               roles:['resp_informatique','resp_informatique_adjoint'] },
  { v:'secours',       l:'Département secours (DPS)',  roles:['resp_dps','resp_dps_adjoint'] },
  { v:'rp',            l:'Relations publiques',        roles:['relations_publiques','relations_publiques_adjoint'] },
  { v:'photo',         l:'Photographes',               roles:['photographe'] },
  { v:'recolte',       l:'Récolteurs de souhait',      roles:['recolteur_souhait'] },
  { v:'admin_asbl',    l:"Administrateur de l'ASBL",   roles:['administrateur_asbl'] },
]

export function canonRoleAsbl(role) {
  return ALIAS_ROLE_ASBL[role] || role
}

export function lblRoleAsbl(v) {
  const k = canonRoleAsbl(v)
  return ROLES_ASBL.find(r => r.v === k)?.l || k
}

/** Formes féminines des titres ASBL (civilité Madame). */
const ROLES_ASBL_FEMININ = {
  president: 'Présidente',
  vice_president: 'Vice-présidente',
  tresorier: 'Trésorière',
  tresorier_adjoint: 'Trésorière adjointe',
  resp_logistique: 'Responsable logistique',
  resp_logistique_adjoint: 'Adjointe logistique',
  coord_transport: 'Coordinatrice transport',
  coord_transport_adjoint: 'Adjointe coordinatrice transport',
  coord_medical: 'Coordinatrice médicale',
  coord_medical_adjoint: 'Adjointe coordinatrice médicale',
  coordinateur_medical: 'Coordinatrice médicale',
  recolteur_souhait: 'Récolteuse de souhait',
  coord_benevoles: 'Coordinatrice bénévoles',
  coord_benevoles_adjoint: 'Adjointe coordinatrice bénévoles',
  relations_publiques: 'Relations publiques',
  relations_publiques_adjoint: 'Adjointe relations publiques',
  photographe: 'Photographe',
  resp_informatique: 'Coordinatrice informatique',
  resp_informatique_adjoint: 'Coordinatrice informatique adjointe',
  resp_dps: 'Responsable DPS',
  resp_dps_adjoint: 'Adjointe responsable DPS',
  administrateur_asbl: "Administratrice de l'ASBL",
}

/** Titre ASBL selon la civilité de la fiche (`madame` → forme féminine). */
export function lblRoleAsblSelonCivilite(role, civilite) {
  const k = canonRoleAsbl(role)
  if (String(civilite || '').toLowerCase() === 'madame' && ROLES_ASBL_FEMININ[k]) {
    return ROLES_ASBL_FEMININ[k]
  }
  return lblRoleAsbl(k)
}

export function rangsDeLequipe(equipe) {
  const seen = new Set()
  const out = []
  for (const r of equipe.roles || []) {
    const k = canonRoleAsbl(r)
    if (!k || k === 'simple_volontaire' || seen.has(k)) continue
    seen.add(k)
    out.push({ v: k, l: libelleRangAsbl(k, equipe) })
  }
  return out
}

export function libelleRangAsbl(role, equipe) {
  const k = canonRoleAsbl(role)
  if (RANG_PAR_ROLE[k]) return RANG_PAR_ROLE[k]
  const n = rangsUniques(equipe).length
  if (n <= 1) return lblRoleAsbl(k)
  if (k.endsWith('_adjoint')) return 'Adjoint'
  return 'Responsable'
}

function rangsUniques(equipe) {
  const seen = new Set()
  const out = []
  for (const r of equipe.roles || []) {
    const k = canonRoleAsbl(r)
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push(k)
  }
  return out
}

export function equipeDuRoleAsbl(role) {
  const k = canonRoleAsbl(role)
  return EQUIPES_ASBL.find(e => (e.roles || []).some(r => canonRoleAsbl(r) === k))
}

/** Clés d’office spécifiques (pas simple_volontaire). */
export function rolesAsblSpecifiques(roles) {
  const seen = new Set()
  const out = []
  for (const r of Array.isArray(roles) ? roles : []) {
    const k = canonRoleAsbl(r)
    if (!k || k === 'simple_volontaire' || seen.has(k)) continue
    seen.add(k)
    out.push(k)
  }
  return out
}

export function aRoleAsblParticulier(roles) {
  return rolesAsblSpecifiques(roles).length > 0
}

/** Libellé lu par le volontaire : « Coordination — adjoint », sans « simple volontaire ». */
export function libelleRoleAsblPropre(role) {
  const k = canonRoleAsbl(role)
  const eq = equipeDuRoleAsbl(k)
  if (!eq) return lblRoleAsbl(k)
  const rangs = rangsDeLequipe(eq)
  if (rangs.length <= 1) return eq.l
  const rang = rangs.find(r => r.v === k)
  return eq.l + ' — ' + String(rang?.l || lblRoleAsbl(k)).toLowerCase()
}

export function libellesRolesAsblPropres(roles) {
  return rolesAsblSpecifiques(roles).map(libelleRoleAsblPropre)
}

/** Enregistrement : Non → volontaire, sans rôle ASBL ; Oui → sièges choisis. */
export function rolesAsblPourEnregistrement(particulier, roles) {
  if (!particulier) return []
  return rolesAsblSpecifiques(roles)
}

/** Première équipe déjà pourvue — pour ouvrir l’accordéon à l’édition. */
export function equipeAsblOuverteParDefaut(roles) {
  const spec = new Set(rolesAsblSpecifiques(roles))
  if (!spec.size) return null
  const eq = EQUIPES_ASBL.find(e => rangsDeLequipe(e).some(r => spec.has(r.v)))
  return eq ? eq.v : null
}

/**
 * Équipes dont les membres encodent uniquement LEUR propre disponibilité.
 * Clés = EQUIPES_ASBL.v (informatique, logistique, transport, coordination
 * bénévoles, récolteurs, présidence). Ne pas inventer d’autres sièges.
 */
export const EQUIPES_ASBL_DISPO_SOI = [
  'informatique', 'logistique', 'transport', 'benevoles', 'recolte', 'presidence',
]

/** Sièges ASBL (hors liste ci-dessus) dont responsable / adjoint encode pour autrui. */
export function rolesAsblEncoderDisposAutrui() {
  const out = []
  const seen = new Set()
  for (const eq of EQUIPES_ASBL) {
    if (EQUIPES_ASBL_DISPO_SOI.includes(eq.v)) continue
    for (const r of eq.roles || []) {
      const k = canonRoleAsbl(r)
      if (!k || k === 'simple_volontaire' || seen.has(k)) continue
      seen.add(k)
      out.push(k)
    }
  }
  return out
}

/**
 * Encoder pour quelqu’un d’autre : sièges hors EQUIPES_ASBL_DISPO_SOI
 * (coordination médicale, trésorerie, RP, administrateur ASBL, …)
 * + compte admin / coordinateur. Présidence, IT, logistique, transport,
 * bénévoles et récolteurs restent sur leur propre calendrier.
 */
export function peutEncoderDisposPourAutruiDepuisFiche(roleCompte, rolesAsblList) {
  if (!roleCompte || roleCompte === 'partenaire') return false
  if (roleCompte === 'admin' || roleCompte === 'coordinateur' || roleCompte === 'tresorier') return true
  const spec = new Set(rolesAsblSpecifiques(rolesAsblList))
  return rolesAsblEncoderDisposAutrui().some(r => spec.has(r))
}

/** Rang « responsable » de chaque équipe EQUIPES_ASBL (pas les adjoints / vice-président). */
export function rolesAsblResponsables() {
  const out = []
  const seen = new Set()
  for (const eq of EQUIPES_ASBL) {
    const rangs = rangsDeLequipe(eq)
    for (const r of rangs) {
      if (rangs.length > 1 && (r.v.endsWith('_adjoint') || r.v === 'vice_president')) continue
      if (seen.has(r.v)) continue
      seen.add(r.v)
      out.push(r.v)
    }
  }
  return out
}

export function estResponsableAsblDepuisFiche(roleCompte, rolesAsblList) {
  if (!roleCompte || roleCompte === 'partenaire') return false
  if (roleCompte === 'admin' || roleCompte === 'president' || roleCompte === 'coordinateur' || roleCompte === 'tresorier') return true
  const spec = new Set(rolesAsblSpecifiques(rolesAsblList))
  return rolesAsblResponsables().some(r => spec.has(r))
}

/**
 * Code HTML / vignette des événements internes : équipe informatique
 * (responsable + adjoint) et admin / président — pas tous les managers.
 */
export function peutEditerEvenementsInternesDepuisFiche(roleCompte, rolesAsblList) {
  if (!roleCompte || roleCompte === 'partenaire') return false
  if (roleCompte === 'admin' || roleCompte === 'president') return true
  const spec = new Set(rolesAsblSpecifiques(rolesAsblList))
  return ['president', 'resp_informatique', 'resp_informatique_adjoint'].some(r => spec.has(r))
}

const PASTELS = ['peach', 'lavender', 'sage', 'sand']

export function teintePastel(id) {
  const s = String(id || '')
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return PASTELS[h % PASTELS.length]
}

/** Médical : teinte métier. Autres : pastels stables par personne (tags du mois). */
export function teinteCalendrier(role, fiche, userId) {
  const t = teinteDispo(role, fiche)
  if (t === 'nonmed' || t === 'autre') return teintePastel(userId)
  return t
}

export const SPECIALISATIONS_INF = [
  { v:'siamu',            l:'SIAMU (soins intensifs / urgences)' },
  { v:'oncologie',        l:'Oncologie' },
  { v:'soins_palliatifs', l:'Soins palliatifs' },
  { v:'pediatrie',        l:'Pédiatrie' },
  { v:'geriatrie',        l:'Gériatrie' },
  { v:'sante_mentale',    l:'Santé mentale et psychiatrie' },
  { v:'salle_operation',  l:"Salle d'opération" },
  { v:'anesthesie',       l:'Anesthésie' },
  { v:'autre',            l:'Autre' },
]
