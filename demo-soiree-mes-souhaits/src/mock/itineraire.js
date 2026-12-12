/**
 * Trajets fictifs pour la démo soirée — aucun appel edge / Supabase / OSM.
 * Les distances affichées sont indicatives (prise en main uniquement).
 */

export function sansAccent(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

export function scoreLieu() { return 0 }
export function choisirLieu() { return null }

export function fmtKm(metres) {
  if (metres == null || !Number.isFinite(metres)) return ''
  const km = metres / 1000
  const n = km < 10
    ? km.toLocaleString('fr-BE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : Math.round(km).toLocaleString('fr-BE')
  return `${n} km`
}

export function fmtDuree(secondes) {
  if (secondes == null || !Number.isFinite(secondes)) return ''
  const min = Math.max(1, Math.round(secondes / 60))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

export function fmtMesure(leg) {
  if (!leg || !Number.isFinite(leg.metres) || !Number.isFinite(leg.secondes)) return ''
  return `${fmtKm(leg.metres)} · ${fmtDuree(leg.secondes)}`
}

export function totalMesures(legs) {
  if (!legs?.length || legs.some(l => !l)) return null
  return legs.reduce((a, l) => ({
    metres: a.metres + l.metres,
    secondes: a.secondes + l.secondes,
  }), { metres: 0, secondes: 0 })
}

/** Segments démo : base → PEC → destination → retour (ordre des étapes UI). */
const LEGS_DEMO = [
  { metres: 6800, secondes: 600 },
  { metres: 12000, secondes: 1140 },
  { metres: 13000, secondes: 1200 },
  { metres: 6900, secondes: 600 },
]

export async function mesurerEtapes(textes) {
  const n = Math.max(0, (textes || []).filter(Boolean).length - 1)
  if (n <= 0) return []
  return Array.from({ length: n }, (_, i) => LEGS_DEMO[i] || LEGS_DEMO[LEGS_DEMO.length - 1])
}
