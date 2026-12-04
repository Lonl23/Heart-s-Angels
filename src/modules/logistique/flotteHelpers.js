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

/** Montant compact pour le centre du donut. */
export function fmtEuroCentre(n) {
  if (n == null || n === '' || !Number.isFinite(Number(n))) return '—'
  const x = Number(n)
  return x.toLocaleString('fr-BE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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

function clamp01(x) {
  return Math.max(0, Math.min(1, x))
}

/** CT : patients → 6 mois. */
export function prochainControleTechnique(vehicule) {
  const docs = vehicule?.documents || {}
  const ct = docs.controle_technique || {}
  const patients = vehicule?.transporte_patients !== false
  const mois = patients ? 6 : 12
  const fenetreJours = Math.round(mois * 30.44)
  let echeance = ct.date_validite || null
  if (!echeance && ct.path) {
    const base = ct.date_fait || (ct.uploaded_at ? String(ct.uploaded_at).slice(0, 10) : null)
    echeance = ajouterMois(base, mois)
  }

  const base = {
    titre: 'Contrôle technique',
    mois,
    echeance,
  }

  if (!echeance) {
    return {
      ...base,
      label: patients ? 'CT manquant (6 mois)' : 'CT manquant',
      urgent: true,
      jours: null,
      ratio: 0,
      centre: '—',
      sous: 'à planifier',
      c: '#A32D2D',
      bg: '#FCEBEB',
    }
  }

  const j = joursRestants(echeance)
  if (j < 0) {
    return {
      ...base,
      label: `CT expiré (${fmtDate(echeance)})`,
      urgent: true,
      jours: j,
      ratio: 0,
      centre: 'Expiré',
      sous: fmtDate(echeance),
      c: '#A32D2D',
      bg: '#FCEBEB',
    }
  }

  const ratio = clamp01(j / fenetreJours)
  const urgent = j <= 45
  return {
    ...base,
    label: urgent ? `CT dans ${j} j` : `CT ${fmtDate(echeance)}`,
    urgent,
    jours: j,
    ratio,
    centre: `${j} j`,
    sous: 'restants',
    c: urgent ? '#9A6700' : '#3B6D11',
    bg: urgent ? '#FFF3CD' : '#EAF3DE',
  }
}

/** Prochain entretien : date et/ou km. */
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
      titre: 'Entretien',
      label: 'Entretien non paramétré',
      urgent: false,
      ratio: 0,
      centre: '—',
      sous: 'à paramétrer',
      c: '#7A7470',
      bg: 'var(--bg-alt)',
    }
  }

  let ratioDate = null
  let jours = null
  let urgentDate = false
  let labelDate = null

  if (mois) {
    if (!dernierLe) {
      urgentDate = true
      labelDate = `tous les ${mois} mois`
      ratioDate = 0
    } else {
      const ech = ajouterMois(dernierLe, mois)
      jours = joursRestants(ech)
      const fenetre = Math.round(mois * 30.44)
      if (jours < 0) {
        urgentDate = true
        labelDate = `en retard (${fmtDate(ech)})`
        ratioDate = 0
      } else {
        ratioDate = clamp01(jours / fenetre)
        urgentDate = jours <= 30
        labelDate = urgentDate ? `dans ${jours} j` : fmtDate(ech)
      }
    }
  }

  let ratioKm = null
  let resteKm = null
  let urgentKm = false
  let labelKm = null

  if (tousKm) {
    if (dernierKm == null || !Number.isFinite(dernierKm)) {
      urgentKm = true
      labelKm = `tous les ${Math.round(tousKm).toLocaleString('fr-BE')} km`
      ratioKm = 0
    } else if (kmActuel != null && Number.isFinite(kmActuel)) {
      resteKm = Math.round(dernierKm + tousKm - kmActuel)
      if (resteKm <= 0) {
        urgentKm = true
        labelKm = `km dépassé`
        ratioKm = 0
      } else {
        ratioKm = clamp01(resteKm / tousKm)
        urgentKm = resteKm <= 1000
        labelKm = fmtKm(resteKm)
      }
    } else {
      labelKm = `prochain ${fmtKm(dernierKm + tousKm)}`
      ratioKm = 0.5
    }
  }

  // Le plus urgent (plus petit ratio) gagne pour l’anneau
  let ratio = 0
  let centre = '—'
  let sous = 'restants'
  let urgent = false
  const parts = []

  if (ratioDate != null && ratioKm != null) {
    if (ratioDate <= ratioKm) {
      ratio = ratioDate
      centre = jours != null && jours >= 0 ? `${jours} j` : '—'
      sous = 'avant échéance'
      urgent = urgentDate
    } else {
      ratio = ratioKm
      centre = resteKm != null && resteKm > 0 ? fmtKm(resteKm) : '—'
      sous = 'avant entretien'
      urgent = urgentKm
    }
    if (labelDate) parts.push(labelDate)
    if (labelKm) parts.push(labelKm)
  } else if (ratioDate != null) {
    ratio = ratioDate
    centre = jours != null && jours >= 0 ? `${jours} j` : '—'
    sous = 'avant échéance'
    urgent = urgentDate
    if (labelDate) parts.push(labelDate)
  } else if (ratioKm != null) {
    ratio = ratioKm
    centre = resteKm != null && resteKm > 0 ? fmtKm(resteKm) : '—'
    sous = 'avant entretien'
    urgent = urgentKm
    if (labelKm) parts.push(labelKm)
  }

  if (urgentDate || urgentKm) urgent = true

  return {
    titre: 'Entretien',
    label: parts.join(' · ') || 'Entretien',
    urgent,
    ratio,
    centre,
    sous,
    jours,
    resteKm,
    c: urgent ? (ratio === 0 ? '#A32D2D' : '#9A6700') : '#3B6D11',
    bg: urgent ? (ratio === 0 ? '#FCEBEB' : '#FFF3CD') : '#EAF3DE',
  }
}

/** Donut dépenses : arc = part carburant / total (sinon activité). */
export function jaugeDepenses(total, parType = {}) {
  const t = Number(total) || 0
  const carb = Number(parType.carburant) || 0
  const rep = Number(parType.reparation) || 0
  const autre = Number(parType.autre) || 0
  const somme = carb + rep + autre
  let ratio = 0
  if (somme > 0) ratio = clamp01(carb / somme || 0.12)
  else if (t > 0) ratio = 0.18
  return {
    titre: 'Dépenses',
    ratio,
    centre: fmtEuroCentre(t),
    sous: 'Total',
    urgent: false,
    label: fmtEuro(t),
  }
}
