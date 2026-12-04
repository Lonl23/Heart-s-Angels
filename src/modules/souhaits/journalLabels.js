import { GROUPES } from './missionSchema'

/** Libellés humains pour les clés journalisées dans le dossier. */
const EXTRA = {
  lieux_annexes: 'Lieux annexes',
  dest_nom: 'Destination — nom',
  dest_privee: 'Destination privée',
  dest_frequente_id: 'Destination fréquente',
  dest_annuaire_id: 'Destination (annuaire)',
  dest_docs: 'Documents destination',
  pec_inst_source: 'Source institution PEC',
  pec_type: 'Type de prise en charge',
  retour_type: 'Type de retour',
  ne_pas_reanimer: 'Ne pas réanimer',
  notes_medicales: 'Notes médicales',
  vecteurs: 'Vecteurs & équipages',
  materiel: 'Matériel',
  equipe_pluri: 'Équipe pluridisciplinaire',
  protocole_detresse: 'Protocole détresse',
  stupefiants: 'Stupéfiants',
  terrain_photos: 'Photos terrain',
  recolteurs: 'Récolteurs',
  categories: 'Catégories',
  rencontre: 'Rencontre',
}

const FROM_SCHEMA = Object.fromEntries(
  (GROUPES || []).flatMap(g => (g.fields || []).map(f => [f.k, f.l])),
)

export function lblCleJournal(cle) {
  if (!cle) return ''
  return EXTRA[cle] || FROM_SCHEMA[cle] || String(cle).replace(/_/g, ' ')
}

export const LIB_ACTION = {
  entree: 'Accès au dossier',
  sortie: 'Fermeture du dossier',
  modification: 'Modification',
}

export function heureJournal(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('fr-BE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}
