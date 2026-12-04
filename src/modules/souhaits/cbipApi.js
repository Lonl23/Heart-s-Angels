import { supabase } from '@/lib/supabase'

/** Mappe une ligne RPC chercher_cbip vers un objet UI stable. */
export function mapCbipRow(r) {
  if (!r) return null
  return {
    cnk: r.cnk || '',
    marque: r.marque || '',
    specialite: r.specialite || '',
    dci: r.dci || '',
    dosage: r.dosage || '',
    voie: r.voie || '',
    posologie: r.posologie || '',
    score: r.score,
  }
}

/** Recherche CBIP (marque, spécialité ou DCI). */
export async function chercherCbip(q, limit = 20) {
  const query = String(q || '').trim()
  if (query.length < 2) return []
  const { data, error } = await supabase.rpc('chercher_cbip', {
    p_q: query,
    p_limit: limit,
  })
  if (error) throw error
  return (data || []).map(mapCbipRow)
}

/** Meilleure suggestion CBIP pour un libellé libre (IA / saisie). */
export async function suggererCbip(libellé) {
  const q = String(libellé || '').trim()
  if (q.length < 2) return null
  const hits = await chercherCbip(q, 8)
  return hits[0] || null
}

/** Enrichit une ligne de traitement proposée avec un match CBIP. */
export async function enrichirLigneAvecCbip(ligne) {
  const base = { ...ligne, _cbip: null, _cbip_choix: true, _inclus: true }
  const cle = [ligne.marque, ligne.medicament, ligne.dci].filter(Boolean).join(' ')
  try {
    const hits = await chercherCbip(cle || ligne.medicament, 6)
    if (!hits.length) return base
    const best = hits[0]
    return {
      ...base,
      _cbip: best,
      _cbip_hits: hits,
      medicament: ligne.medicament || best.specialite || best.marque,
      marque: ligne.marque || best.marque || '',
      dci: ligne.dci || best.dci || '',
      dosage: ligne.dosage || best.dosage || null,
      voie: ligne.voie || best.voie || null,
      cbip_cnk: best.cnk,
      posologie_cbip: best.posologie || null,
    }
  } catch {
    return base
  }
}

export function libelleCbip(p) {
  if (!p) return ''
  return [p.marque || p.specialite, p.dci && `DCI : ${p.dci}`, p.dosage].filter(Boolean).join(' · ')
}

export const VOIES_TRAITEMENT = [
  { v: '', l: '—' },
  { v: 'PO', l: 'Per os (PO)' },
  { v: 'IV', l: 'Intraveineuse (IV)' },
  { v: 'IM', l: 'Intramusculaire (IM)' },
  { v: 'SC', l: 'Sous-cutanée (SC)' },
  { v: 'SL', l: 'Sublinguale (SL)' },
  { v: 'rectale', l: 'Rectale' },
  { v: 'inhalation', l: 'Inhalation' },
  { v: 'cutanée', l: 'Cutanée / topique' },
  { v: 'nasale', l: 'Nasale' },
  { v: 'oculaire', l: 'Oculaire' },
  { v: 'Autre', l: 'Autre' },
]
