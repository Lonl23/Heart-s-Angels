export const TYPES_NOTIF = [
  { v: 'assignation_souhait', l: 'Affectation à un souhait', icon: '🚑' },
  { v: 'rappel_mission', l: 'Rappel la veille, le matin et le soir', icon: '🌅' },
  { v: 'changement_souhait', l: 'Changement de date, d’heure ou de lieu', icon: '🔄' },
  { v: 'liberation_souhait', l: 'Souhait annulé ou non réalisé', icon: '↩️' },
  { v: 'helpdesk_reponse', l: 'Réponse du helpdesk', icon: '💬' },
  { v: 'echeance_perso', l: 'Ma sélection médicale arrive à échéance', icon: '🪪' },
  { v: 'souhait_agenda', l: 'Nouveau souhait à l’agenda', icon: '📅' },
  { v: 'demande_souhait', l: 'Nouvelle demande de souhait', icon: '⭐' },
  { v: 'equipage_incomplet', l: 'Équipage incomplet', icon: '👥' },
  { v: 'rapport_materiel', l: 'Rapport d’utilisation de matériel', icon: '📦' },
  { v: 'peremption_stock', l: 'Alertes de péremption', icon: '⏰' },
  { v: 'stock_bas', l: 'Stock sous le seuil', icon: '📉' },
  { v: 'oxygene_basse', l: 'Oxygène bas', icon: '🫁' },
  { v: 'entretien_materiel', l: 'Entretien de matériel', icon: '🔧' },
  { v: 'commande_rappel', l: 'Commande à relancer', icon: '🛒' },
  { v: 'ticket_plein', l: 'Ticket de plein du matin', icon: '⛽' },
  { v: 'protocole_detresse', l: 'Protocole de détresse', icon: '🚨' },
  { v: 'rapport_medical_envoye', l: 'Rapport médical envoyé', icon: '📄' },
  { v: 'helpdesk_nouveau', l: 'Nouveau bug ou suggestion', icon: '🛠️' },
  { v: 'dispo_retiree', l: 'Disponibilité retirée', icon: '📆' },
  { v: 'echeance_staff', l: 'Sélection médicale d’un volontaire', icon: '📋' },
  { v: 'acces_preparation_souhait', l: 'Accès préparation souhait (hors équipe)', icon: '🛂' },
  { v: 'souhait_pret_photographe', l: 'Souhait prêt (photographes)', icon: '📷' },
]

/** Types reçus par tout le staff (affectation, rappels, agenda…). */
export const TYPES_NOTIF_PERSONNELS = new Set([
  'assignation_souhait',
  'rappel_mission',
  'changement_souhait',
  'liberation_souhait',
  'helpdesk_reponse',
  'echeance_perso',
  'souhait_agenda',
])

/**
 * Rôles ASBL ciblés par type d’alerte d’équipe
 * (miroir de public.roles_equipe_notification + types hors digest).
 * Admin compte reçoit aussi toutes les alertes d’équipe.
 */
export const ROLES_EQUIPE_NOTIF = {
  demande_souhait: ['recolteur_souhait'],
  equipage_incomplet: ['coord_benevoles', 'coord_benevoles_adjoint', 'coord_transport', 'coord_transport_adjoint'],
  rapport_materiel: ['resp_logistique', 'resp_logistique_adjoint'],
  peremption_stock: ['resp_logistique', 'resp_logistique_adjoint'],
  stock_bas: ['resp_logistique', 'resp_logistique_adjoint'],
  oxygene_basse: ['resp_logistique', 'resp_logistique_adjoint'],
  entretien_materiel: ['resp_logistique', 'resp_logistique_adjoint'],
  commande_rappel: ['resp_logistique', 'resp_logistique_adjoint'],
  ticket_plein: ['tresorier', 'tresorier_adjoint', 'president', 'vice_president'],
  protocole_detresse: ['coord_medical', 'coord_medical_adjoint', 'coordinateur_medical'],
  rapport_medical_envoye: [
    'coord_medical', 'coord_medical_adjoint', 'coordinateur_medical',
    'resp_informatique', 'resp_informatique_adjoint',
  ],
  helpdesk_nouveau: ['resp_informatique', 'resp_informatique_adjoint'],
  dispo_retiree: ['coord_benevoles', 'coord_benevoles_adjoint'],
  echeance_staff: ['coord_benevoles', 'coord_benevoles_adjoint'],
  acces_preparation_souhait: ['president', 'vice_president'],
  souhait_pret_photographe: ['photographe'],
}

export const PREFS_VIDES = Object.fromEntries(TYPES_NOTIF.map(t => [t.v, true]))

export function lblTypeNotif(v) {
  return TYPES_NOTIF.find(t => t.v === v)?.l || v
}

export function iconTypeNotif(v) {
  return TYPES_NOTIF.find(t => t.v === v)?.icon || '🔔'
}

export function prefsDepuisFiche(fiche) {
  const p = fiche?.notif_prefs && typeof fiche.notif_prefs === 'object' ? fiche.notif_prefs : {}
  const out = { ...PREFS_VIDES }
  for (const t of TYPES_NOTIF) {
    if (typeof p[t.v] === 'boolean') out[t.v] = p[t.v]
  }
  return out
}

export function estPiloteNotifications(profile) {
  if (!profile || profile.role === 'partenaire') return false
  if (profile.role === 'admin' || profile.role === 'president') return true
  const roles = profile.fiche?.roles_asbl || []
  return roles.includes('president') || roles.includes('resp_informatique')
}

/** True si ce profil peut réellement recevoir ce type de push / cloche. */
export function peutRecevoirTypeNotif(type, { role, rolesAsbl } = {}) {
  if (!type || role === 'partenaire') return false
  if (TYPES_NOTIF_PERSONNELS.has(type)) return true
  if (role === 'admin') return true
  const requis = ROLES_EQUIPE_NOTIF[type]
  if (!requis?.length) return false
  const roles = Array.isArray(rolesAsbl) ? rolesAsbl : []
  return requis.some(r => roles.includes(r))
}

/** Liste des interrupteurs à afficher sur la fiche (uniquement ce qu’on peut recevoir). */
export function typesNotifPourProfil({ role, rolesAsbl } = {}) {
  return TYPES_NOTIF.filter(t => peutRecevoirTypeNotif(t.v, { role, rolesAsbl }))
}
