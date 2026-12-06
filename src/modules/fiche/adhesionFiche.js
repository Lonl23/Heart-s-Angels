/** Cotisation annuelle + dotations RH (stockés dans profiles.fiche). */

export const SERVICES_ADHESION = [
  { v: 'accompagnants', l: 'Accompagnants' },
  { v: 'soutien', l: 'Soutien' },
  { v: 'staff', l: 'Staff' },
  { v: 'administrateurs', l: 'Administrateurs' },
]

export function servicesAdhesionVides() {
  return { accompagnants: false, soutien: false, staff: false, administrateurs: false }
}

export function servicesAdhesionNormalises(raw) {
  const base = servicesAdhesionVides()
  if (!raw || typeof raw !== 'object') return base
  for (const k of Object.keys(base)) base[k] = !!raw[k]
  return base
}

export function adresseDetailVide() {
  return { rue: '', cp: '', localite: '', pays: 'Belgique' }
}

export function adresseDetailNormalisee(raw, adresseLibre) {
  const base = adresseDetailVide()
  if (raw && typeof raw === 'object') {
    return {
      rue: String(raw.rue || '').trim(),
      cp: String(raw.cp || '').trim(),
      localite: String(raw.localite || '').trim(),
      pays: String(raw.pays || 'Belgique').trim() || 'Belgique',
    }
  }
  // Ancienne fiche : une seule ligne d’adresse libre.
  if (adresseLibre) return { ...base, rue: String(adresseLibre).trim() }
  return base
}

export function adresseLigne(detail) {
  const d = adresseDetailNormalisee(detail)
  const ville = [d.cp, d.localite].filter(Boolean).join(' ')
  return [d.rue, ville, d.pays].filter(Boolean).join(', ')
}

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

/**
 * Cotisation = membre effectif de l’assemblée générale (année civile).
 * Les autres situations (bénévole, inactif, suspendu, exclu) sont à part.
 */
export const STATUTS_MEMBRE = [
  { v: 'effectif', l: 'Membre effectif (AG)' },
  { v: 'benevole', l: 'Bénévole de l’année en cours' },
  { v: 'inactif', l: 'Membre inactif' },
  { v: 'suspendu', l: 'Membre suspendu' },
  { v: 'exclu', l: 'Membre exclu' },
]

/** Situations encodables à la main (l’effectif vient de la cotisation). */
export const STATUTS_SITUATION = STATUTS_MEMBRE.filter(s => s.v !== 'effectif')

const STATUTS_OK = new Set(STATUTS_MEMBRE.map(s => s.v))

export const DOC_AUTORISATION_PHOTOS = 'autorisation_photos'
export const DOC_AUTORISATION_DIFFUSION = 'autorisation_diffusion'

export function aDocumentType(docs, type) {
  return (Array.isArray(docs) ? docs : []).some(d => d && d.type === type && d.path)
}

/** Une autorisation n’est valide que si le document signé est présent. */
export function autorisationsEffectives(fiche) {
  const docs = fiche?.documents
  return {
    autorisation_photos: !!fiche?.autorisation_photos && aDocumentType(docs, DOC_AUTORISATION_PHOTOS),
    autorisation_diffusion_interne: !!fiche?.autorisation_diffusion_interne && aDocumentType(docs, DOC_AUTORISATION_DIFFUSION),
  }
}

export function appartenanceVide(annee = anneeCivile()) {
  return {
    statut: '',
    annee,
    justification: '',
    date_debut: '',
    date_fin: '',
  }
}

export function appartenanceNormalisee(raw, cotisations) {
  const base = appartenanceVide()
  const r = raw && typeof raw === 'object' ? raw : {}
  let statut = STATUTS_OK.has(r.statut) ? r.statut : ''
  const annee = Number(r.annee)
  base.annee = Number.isFinite(annee) && annee >= 1990 && annee <= 2100 ? annee : anneeCivile()
  base.justification = String(r.justification || '').trim()
  base.date_debut = r.date_debut || ''
  base.date_fin = r.date_fin || ''
  const enOrdre = !!cotisationAnnee(cotisations, base.annee)?.en_ordre
  // Cotisation en ordre ⇒ membre effectif AG, sauf suspension / exclusion.
  if (enOrdre && statut !== 'suspendu' && statut !== 'exclu') statut = 'effectif'
  else if (!statut && enOrdre) statut = 'effectif'
  else if (statut === 'effectif' && !enOrdre) statut = ''
  base.statut = statut
  return base
}

export function lblStatutMembre(statut, annee = anneeCivile()) {
  if (statut === 'effectif') return `Membre effectif AG ${annee}`
  if (statut === 'benevole') return `Bénévole ${annee}`
  if (statut === 'inactif') return 'Membre inactif'
  if (statut === 'suspendu') return 'Membre suspendu'
  if (statut === 'exclu') return 'Membre exclu'
  return `Cotisation AG ${annee} ?`
}

export function pillStatutMembre(fiche, annee = anneeCivile()) {
  const ap = appartenanceNormalisee(fiche?.appartenance, fiche?.cotisations)
  const an = ap.statut === 'effectif' || ap.statut === 'benevole' ? (ap.annee || annee) : annee
  return {
    statut: ap.statut,
    label: lblStatutMembre(ap.statut, an),
    ok: ap.statut === 'effectif' || ap.statut === 'benevole',
    warn: ap.statut === 'suspendu' || ap.statut === 'exclu' || ap.statut === 'inactif',
  }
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

/** Membre effectif AG = cotisation en ordre pour l’année (hors suspendu / exclu). */
export function estMembreEffectif(fiche, annee = anneeCivile()) {
  const ap = appartenanceNormalisee(fiche?.appartenance, fiche?.cotisations)
  if (ap.statut === 'suspendu' || ap.statut === 'exclu') return false
  return !!cotisationAnnee(fiche?.cotisations, annee)?.en_ordre
}

export function estBenevoleAnnee(fiche, annee = anneeCivile()) {
  const ap = appartenanceNormalisee(fiche?.appartenance, fiche?.cotisations)
  return ap.statut === 'benevole' && Number(ap.annee) === Number(annee)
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

/**
 * Pose une situation (bénévole / inactif / suspendu / exclu) ou force l’effectif via cotisation.
 * L’effectif AG se gagne en cochant la cotisation, pas via le sélecteur de situation.
 */
export function appliquerStatutMembre(fiche, patch) {
  const f = fiche && typeof fiche === 'object' ? fiche : {}
  const prev = appartenanceNormalisee(f.appartenance, f.cotisations)
  const annee = Number(patch?.annee) || prev.annee || anneeCivile()
  let cotisations = cotisationsNormalisees(f.cotisations)
  let nextRaw = { ...prev, ...patch, annee }

  if (patch?.statut === 'effectif') {
    const row = cotisationAnnee(cotisations, annee) || { annee }
    cotisations = upsertCotisation(cotisations, { ...row, annee, en_ordre: true })
    nextRaw = { ...nextRaw, statut: 'effectif', justification: '', date_debut: '', date_fin: '' }
  } else if (patch?.statut && patch.statut !== 'effectif') {
    // Situation hors AG : plus « en ordre » pour cette année.
    const row = cotisationAnnee(cotisations, annee) || { annee }
    cotisations = upsertCotisation(cotisations, { ...row, annee, en_ordre: false })
  }

  const next = appartenanceNormalisee(nextRaw, cotisations)
  return { ...f, appartenance: next, cotisations }
}

/** Coche / décoche la cotisation AG et aligne le statut effectif. */
export function appliquerCotisationAg(fiche, { annee = anneeCivile(), en_ordre, ...rest } = {}) {
  const f = fiche && typeof fiche === 'object' ? fiche : {}
  const prev = appartenanceNormalisee(f.appartenance, f.cotisations)
  const row = cotisationAnnee(f.cotisations, annee) || { annee }
  const cotisations = upsertCotisation(f.cotisations, { ...row, ...rest, annee, en_ordre: !!en_ordre })
  let appartenance = { ...prev, annee }
  if (en_ordre) {
    appartenance = {
      ...appartenance,
      statut: (prev.statut === 'suspendu' || prev.statut === 'exclu') ? prev.statut : 'effectif',
      justification: (prev.statut === 'suspendu' || prev.statut === 'exclu') ? prev.justification : '',
      date_debut: (prev.statut === 'suspendu' || prev.statut === 'exclu') ? prev.date_debut : '',
      date_fin: prev.statut === 'suspendu' ? prev.date_fin : '',
    }
  } else if (prev.statut === 'effectif') {
    appartenance = { ...appartenance, statut: '' }
  }
  return {
    ...f,
    cotisations,
    appartenance: appartenanceNormalisee(appartenance, cotisations),
  }
}

function nid() {
  return (crypto.randomUUID && crypto.randomUUID()) || `d${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function dotationVide() {
  return {
    vetements: [],
    badge_nominatif: { recu: false },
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
