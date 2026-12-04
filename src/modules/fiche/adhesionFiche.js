/** Cotisation annuelle + dotations RH (stockés dans profiles.fiche). */

export const TYPES_VETEMENT = [
  { v: 'polo', l: 'Polo' },
  { v: 'tshirt', l: 'T-shirt' },
  { v: 'pull', l: 'Pull / sweat' },
  { v: 'veste', l: 'Veste / softshell' },
  { v: 'pantalon', l: 'Pantalon' },
  { v: 'chaussures', l: 'Chaussures' },
  { v: 'autre', l: 'Autre' },
]

export function anneeCivile(d = new Date()) {
  return d.getFullYear()
}

export function cotisationsNormalisees(liste) {
  const rows = Array.isArray(liste) ? liste : []
  const by = new Map()
  for (const r of rows) {
    const annee = Number(r?.annee)
    if (!Number.isFinite(annee) || annee < 1990 || annee > 2100) continue
    by.set(annee, {
      annee,
      en_ordre: !!r.en_ordre,
      date_paiement: r.date_paiement || '',
      montant: r.montant != null && r.montant !== '' ? String(r.montant) : '',
      notes: r.notes || '',
    })
  }
  return [...by.values()].sort((a, b) => b.annee - a.annee)
}

export function cotisationAnnee(liste, annee = anneeCivile()) {
  return cotisationsNormalisees(liste).find(r => r.annee === annee) || null
}

/** Membre effectif = cotisation de l’année civile en cours en ordre. */
export function estMembreEffectif(fiche, annee = anneeCivile()) {
  return !!cotisationAnnee(fiche?.cotisations, annee)?.en_ordre
}

export function upsertCotisation(liste, patch) {
  const annee = Number(patch.annee)
  if (!Number.isFinite(annee)) return cotisationsNormalisees(liste)
  const cur = cotisationsNormalisees(liste).filter(r => r.annee !== annee)
  cur.push({
    annee,
    en_ordre: !!patch.en_ordre,
    date_paiement: patch.date_paiement || '',
    montant: patch.montant != null && patch.montant !== '' ? String(patch.montant) : '',
    notes: patch.notes || '',
  })
  return cur.sort((a, b) => b.annee - a.annee)
}

function nid() {
  return (crypto.randomUUID && crypto.randomUUID()) || `d${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function dotationVide() {
  return {
    vetements: [],
    badge_nominatif: { recu: false, date_remise: '', numero: '', notes: '' },
    badges_institution: [],
  }
}

export function dotationNormalisee(raw) {
  const d = raw && typeof raw === 'object' ? raw : {}
  const badge = d.badge_nominatif && typeof d.badge_nominatif === 'object' ? d.badge_nominatif : {}
  return {
    vetements: Array.isArray(d.vetements)
      ? d.vetements.map(v => ({
        id: v.id || nid(),
        type: v.type || 'autre',
        libelle: v.libelle || '',
        taille: v.taille || '',
        date_remise: v.date_remise || '',
        notes: v.notes || '',
      }))
      : [],
    badge_nominatif: {
      recu: !!badge.recu,
      date_remise: badge.date_remise || '',
      numero: badge.numero || '',
      notes: badge.notes || '',
    },
    badges_institution: Array.isArray(d.badges_institution)
      ? d.badges_institution.map(b => ({
        id: b.id || nid(),
        institution: b.institution || '',
        numero: b.numero || '',
        date_remise: b.date_remise || '',
        date_fin: b.date_fin || '',
        notes: b.notes || '',
      }))
      : [],
  }
}

export function vetementVide() {
  return { id: nid(), type: 'polo', libelle: '', taille: '', date_remise: '', notes: '' }
}

export function badgeInstitutionVide() {
  return { id: nid(), institution: '', numero: '', date_remise: '', date_fin: '', notes: '' }
}

export function lblTypeVetement(v) {
  return TYPES_VETEMENT.find(t => t.v === v)?.l || v || 'Vêtement'
}
