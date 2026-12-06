import { STUPS_COURANTS } from './stupefiantsSchema'
import { protocoleDetresse, dosesLigne } from './missionSchema'

const STUP_NOMS = new Set(
  STUPS_COURANTS.map(s => normaliserNom(s.produit)).filter(Boolean),
)

export function normaliserNom(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Médicament dont le nom ressemble à un stupéfiant courant (ou ligne stups mission). */
export function estNomStupefiant(nom, lignesStups = []) {
  const n = normaliserNom(nom)
  if (!n) return false
  if (STUP_NOMS.has(n)) return true
  for (const s of STUP_NOMS) {
    if (n.includes(s) || s.includes(n)) return true
  }
  for (const l of lignesStups || []) {
    const p = normaliserNom(l.produit)
    if (p && (n.includes(p) || p.includes(n))) return true
  }
  return false
}

export function trouverLigneStup(nom, lignesStups = []) {
  const n = normaliserNom(nom)
  if (!n) return null
  const exact = (lignesStups || []).find(l => normaliserNom(l.produit) === n)
  if (exact) return exact
  return (lignesStups || []).find(l => {
    const p = normaliserNom(l.produit)
    return p && (n.includes(p) || p.includes(n))
  }) || null
}

export function metaMed(m) {
  return (m?.meta && typeof m.meta === 'object') ? m.meta : {}
}

export function libelleAvisMedecin(meta) {
  const a = meta?.avis_medecin
  if (!a || typeof a !== 'object') return ''
  const canal = a.canal === 'sms' ? 'SMS' : a.canal === 'appel' ? 'appel' : ''
  const src = a.source === 'referent' ? 'référent souhait'
    : a.source === 'ha' ? 'médecin HA'
      : a.source === 'tiers' ? 'médecin tiers'
        : ''
  return [canal && `avis ${canal}`, a.nom, src].filter(Boolean).join(' · ')
}

/** Normalise events PRN : string[] ou {heure, stock?, id?}[] → objets. */
export function eventsPrn(prises) {
  const raw = prises?.events
  if (!Array.isArray(raw)) return []
  return raw.map((x, i) => {
    if (typeof x === 'string') return { id: `e${i}`, heure: x, stock: '' }
    return {
      id: x.id || `e${i}`,
      heure: x.heure || x.reelle || '',
      stock: x.stock || '',
      justif_stup: x.justif_stup || '',
    }
  })
}

export function heurePriseCellule(cell) {
  if (!cell || typeof cell !== 'object') return ''
  return cell.reelle || cell.heure || ''
}

/**
 * Assure une ligne SN dans souhait_medicaments pour chaque médicament du protocole de détresse.
 * Idempotent via meta.protocole_ligne_id.
 */
export async function synchroniserProtocoleVersTraitements(supabase, souhaitId, missionOuProto) {
  if (!supabase || !souhaitId) return { ok: false, error: 'Paramètres manquants' }
  const proto = protocoleDetresse(missionOuProto?.protocole_detresse ? missionOuProto : { protocole_detresse: missionOuProto })
  const lignes = (proto.lignes || []).filter(l => String(l.medicament || '').trim())
  if (!lignes.length) return { ok: true, ajoute: 0, maj: 0 }

  const { data: existants, error } = await supabase
    .from('souhait_medicaments')
    .select('id, medicament, dosage, voie, type_admin, meta')
    .eq('souhait_id', souhaitId)
  if (error) return { ok: false, error: error.message }

  const byProtoId = new Map()
  const byNom = new Map()
  for (const m of existants || []) {
    const mid = metaMed(m).protocole_ligne_id
    if (mid) byProtoId.set(String(mid), m)
    byNom.set(normaliserNom(m.medicament), m)
  }

  let ajoute = 0
  let maj = 0
  for (const l of lignes) {
    const lid = String(l.id || '')
    const doses = dosesLigne(l)
    const dosage = doses.map(d => d.dosage).filter(Boolean).join(' / ') || l.dosage || null
    const payloadBase = {
      souhait_id: souhaitId,
      medicament: String(l.medicament).trim(),
      dosage,
      voie: l.voie || null,
      type_admin: 'si_necessaire',
      horaires: null,
      posologie_max: l.dosage_max || null,
      notes: l.contexte ? `Protocole détresse — ${l.contexte}` : 'Issu du protocole de détresse (SN)',
      meta: {
        depuis_protocole_detresse: true,
        protocole_ligne_id: lid || null,
      },
    }
    const deja = (lid && byProtoId.get(lid)) || byNom.get(normaliserNom(l.medicament))
    if (deja) {
      const meta = { ...metaMed(deja), ...payloadBase.meta }
      const { error: e2 } = await supabase.from('souhait_medicaments').update({
        medicament: payloadBase.medicament,
        dosage: payloadBase.dosage,
        voie: payloadBase.voie,
        type_admin: 'si_necessaire',
        posologie_max: payloadBase.posologie_max,
        notes: payloadBase.notes,
        meta,
      }).eq('id', deja.id)
      if (e2) return { ok: false, error: e2.message }
      maj += 1
    } else {
      const { error: e3 } = await supabase.from('souhait_medicaments').insert(payloadBase)
      if (e3) return { ok: false, error: e3.message }
      ajoute += 1
    }
  }
  return { ok: true, ajoute, maj }
}
