/** Compteurs entretien / CT / dépenses pour la flotte. */

export function ajouterMois(dateIso, mois) {
  if (!dateIso || !mois) return null
  const d = new Date(`${String(dateIso).slice(0, 10)}T12:00:00`)
  if (Number.isNaN(d.getTime())) return null
  d.setMonth(d.getMonth() + Number(mois))
  return d.toISOString().slice(0, 10)
}

export function joursRestants(dateIso) {
  if (!dateIso) return null
  const cible = new Date(`${String(dateIso).slice(0, 10)}T12:00:00`)
  const auj = new Date()
  auj.setHours(12, 0, 0, 0)
  return Math.round((cible - auj) / 86400000)
}

export function fmtEuro(n) {
  if (n == null || n === '') return '—'
  const x = Number(n)
  if (!Number.isFinite(x)) return '—'
  return `${x.toLocaleString('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
}

export function fmtKm(n) {
  if (n == null || n === '') return '—'
  const x = Number(n)
  if (!Number.isFinite(x)) return '—'
  return `${Math.round(x).toLocaleString('fr-BE')} km`
}

export function fmtDate(d) {
  if (!d) return null
  const s = String(d).slice(0, 10)
  const [y, m, j] = s.split('-')
  if (!y || !m || !j) return s
  return `${j}/${m}/${y}`
}

/** CT : patients → 6 mois. date_validite du doc, sinon dernier dépôt + intervalle. */
export function prochainControleTechnique(vehicule) {
  const docs = vehicule?.documents || {}
  const ct = docs.controle_technique || {}
  const patients = vehicule?.transporte_patients !== false
  const mois = patients ? 6 : 12
  let echeance = ct.date_validite || null
  if (!echeance && ct.path) {
    const base = ct.date_fait || (ct.uploaded_at ? String(ct.uploaded_at).slice(0, 10) : null)
    echeance = ajouterMois(base, mois)
  }
  if (!echeance) {
    return {
      label: patients ? 'CT manquant (6 mois)' : 'CT manquant',
      urgent: true,
      echeance: null,
      jours: null,
      c: '#A32D2D',
      bg: '#FCEBEB',
    }
  }
  const j = joursRestants(echeance)
  if (j < 0) {
    return {
      label: `CT expiré (${fmtDate(echeance)})`,
      urgent: true,
      echeance,
      jours: j,
      c: '#A32D2D',
      bg: '#FCEBEB',
    }
  }
  if (j <= 45) {
    return {
      label: `CT dans ${j} j`,
      urgent: true,
      echeance,
      jours: j,
      c: '#9A6700',
      bg: '#FFF3CD',
    }
  }
  return {
    label: `CT ${fmtDate(echeance)}`,
    urgent: false,
    echeance,
    jours: j,
    c: '#3B6D11',
    bg: '#EAF3DE',
  }
}

/** Prochain entretien : date et/ou km — le plus proche gagne. */
export function prochainEntretien(vehicule) {
  const mois = Number(vehicule?.entretien_tous_les_mois) || null
  const tousKm = Number(vehicule?.entretien_tous_les_km) || null
  const dernierLe = vehicule?.entretien_dernier_le || null
  const dernierKm = vehicule?.entretien_dernier_km != null
    ? Number(vehicule.entretien_dernier_km)
    : null
  const kmActuel = vehicule?.dernier_km != null ? Number(vehicule.dernier_km) : null

  if (!mois && !tousKm) {
    return {
      label: 'Entretien non paramétré',
      urgent: false,
      c: '#7A7470',
      bg: 'var(--bg-alt)',
    }
  }

  const parts = []
  let urgent = false
  let c = '#3B6D11'
  let bg = '#EAF3DE'

  if (mois) {
    if (!dernierLe) {
      parts.push(`tous les ${mois} mois`)
      urgent = true
      c = '#9A6700'
      bg = '#FFF3CD'
    } else {
      const ech = ajouterMois(dernierLe, mois)
      const j = joursRestants(ech)
      if (j < 0) {
        parts.push(`entretien en retard (${fmtDate(ech)})`)
        urgent = true
        c = '#A32D2D'
        bg = '#FCEBEB'
      } else if (j <= 30) {
        parts.push(`entretien dans ${j} j`)
        urgent = true
        c = '#9A6700'
        bg = '#FFF3CD'
      } else {
        parts.push(`entretien ${fmtDate(ech)}`)
      }
    }
  }

  if (tousKm) {
    if (dernierKm == null || !Number.isFinite(dernierKm)) {
      parts.push(`tous les ${fmtKm(tousKm).replace(' km', '')} km`)
      if (!urgent) {
        urgent = true
        c = '#9A6700'
        bg = '#FFF3CD'
      }
    } else if (kmActuel != null && Number.isFinite(kmActuel)) {
      const reste = Math.round(dernierKm + tousKm - kmActuel)
      if (reste <= 0) {
        parts.push(`entretien km dépassé (${fmtKm(Math.abs(reste))})`)
        urgent = true
        c = '#A32D2D'
        bg = '#FCEBEB'
      } else if (reste <= 1000) {
        parts.push(`entretien dans ${fmtKm(reste)}`)
        urgent = true
        if (c === '#3B6D11') {
          c = '#9A6700'
          bg = '#FFF3CD'
        }
      } else {
        parts.push(`entretien dans ${fmtKm(reste)}`)
      }
    } else {
      parts.push(`prochain à ${fmtKm(dernierKm + tousKm)}`)
    }
  }

  return {
    label: parts.join(' · ') || 'Entretien',
    urgent,
    c,
    bg,
  }
}
