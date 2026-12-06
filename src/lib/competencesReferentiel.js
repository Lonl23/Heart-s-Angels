import { supabase } from '@/lib/supabase'

/** Valeurs de secours si la table n’est pas encore déployée. */
export const COMPETENCES_DEFAUT = [
  { cle: 'ambulancier', categorie: 'Secourisme', libelle: 'ATNUP', besoin_numero: true, label_numero: 'visa', detection: 'qualification', valeur: 'ambulancier', champ_numero: 'ambulancier.visa_atnup', champ_validite: 'ambulancier.atnup_validite', ordre: 10, actif: true },
  { cle: 'amu', categorie: 'Secourisme', libelle: 'AMU', besoin_numero: true, label_numero: '', detection: 'champ_rempli', valeur: '', champ_numero: 'ambulancier.badge_112', champ_validite: 'ambulancier.badge_112_validite', ordre: 20, actif: true },
  { cle: 'secouriste', categorie: 'Secourisme', libelle: 'Secouriste', besoin_numero: false, label_numero: '', detection: 'qualification', valeur: 'secouriste', champ_numero: '', champ_validite: '', ordre: 30, actif: true },
  { cle: 'infirmier', categorie: 'Secourisme', libelle: 'Infirmiers', besoin_numero: true, label_numero: 'visa', detection: 'qualification', valeur: 'infirmier', champ_numero: 'infirmier.visa', champ_validite: 'infirmier.visa_validite', ordre: 40, actif: true },
  { cle: 'medecin', categorie: 'Soins', libelle: 'Médecin', besoin_numero: false, label_numero: '', detection: 'qualification', valeur: 'medecin', champ_numero: '', champ_validite: '', ordre: 50, actif: true },
  { cle: 'kine', categorie: 'Soins', libelle: 'Kiné', besoin_numero: false, label_numero: '', detection: 'qualification', valeur: 'kine', champ_numero: '', champ_validite: '', ordre: 60, actif: true },
  { cle: 'psychologue', categorie: 'Soins', libelle: 'Psychologue', besoin_numero: false, label_numero: '', detection: 'qualification', valeur: 'psychologue', champ_numero: '', champ_validite: '', ordre: 70, actif: true },
  { cle: 'chauffeur', categorie: 'Permis', libelle: 'Chauffeur', besoin_numero: false, label_numero: '', detection: 'qualification', valeur: 'chauffeur', champ_numero: '', champ_validite: '', ordre: 80, actif: true },
  { cle: 'permis_b', categorie: 'Permis', libelle: 'Permis voiture', besoin_numero: false, label_numero: '', detection: 'permis', valeur: 'B', champ_numero: '', champ_validite: '', ordre: 90, actif: true },
  { cle: 'permis_c', categorie: 'Permis', libelle: 'Permis poids lourd', besoin_numero: false, label_numero: '', detection: 'permis', valeur: 'C', champ_numero: '', champ_validite: '', ordre: 100, actif: true },
  { cle: 'permis_e', categorie: 'Permis', libelle: 'Permis remorque', besoin_numero: false, label_numero: '', detection: 'permis', valeur: 'E', champ_numero: '', champ_validite: '', ordre: 110, actif: true },
  { cle: 'selection_medicale', categorie: 'Permis', libelle: 'Sélection médicale', besoin_numero: false, label_numero: '', detection: 'selection', valeur: '', champ_numero: '', champ_validite: 'permis.selection_validite', ordre: 120, actif: true },
]

export async function chargerCompetencesReferentiel() {
  const { data, error } = await supabase
    .from('competences_referentiel')
    .select('*')
    .order('ordre')
  if (error || !Array.isArray(data) || !data.length) return COMPETENCES_DEFAUT
  return data
}

export function getChampFiche(f, path) {
  if (!path) return ''
  const parts = String(path).split('.').filter(Boolean)
  let cur = f
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return ''
    cur = cur[p]
  }
  if (cur == null) return ''
  return String(cur).trim()
}

/** Retrouve une entrée du référentiel par clé stable. */
export function competenceParCle(referentiel, cle) {
  const list = Array.isArray(referentiel) ? referentiel : COMPETENCES_DEFAUT
  return list.find(r => r.cle === cle) || COMPETENCES_DEFAUT.find(r => r.cle === cle) || null
}

export function labelNumeroCompetence(def, { obligatoire = false } = {}) {
  if (!def) return ''
  const nom = (def.libelle || def.categorie || '').trim()
  const prefix = (def.label_numero || '').trim()
  const base = prefix
    ? `N° ${prefix}${nom ? ` ${nom}` : ''}`
    : `N° ${nom || 'badge / visa'}`
  if (obligatoire || def.besoin_numero) return base
  return `${base} (optionnel)`
}
