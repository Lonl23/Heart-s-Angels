/** Catalogue vêtements (stock_catalogue : parents + variantes taille / prix). */

export const CLES_VETEMENT = [
  { v: 'polo', l: 'Polo' },
  { v: 'tshirt', l: 'T-shirt' },
  { v: 'chemise', l: 'Chemise' },
  { v: 'pull', l: 'Pull / sweat' },
  { v: 'veste', l: 'Veste / softshell' },
  { v: 'pantalon', l: 'Pantalon' },
  { v: 'chaussures', l: 'Chaussures' },
  { v: 'autre', l: 'Autre' },
]

export const TAILLES_STD = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL']

export function lblCleVetement(v) {
  return CLES_VETEMENT.find(c => c.v === v)?.l || v || 'Article'
}

export function estBadgeCle(cle) {
  return String(cle || '').startsWith('badge')
}

/** Parents vêtements (hors badges), actifs. */
export function parentsVetements(cats, { commandables = false, inclureInactifs = false } = {}) {
  return (cats || [])
    .filter(c => {
      if (!c.dotation_personnel || c.parent_id) return false
      if (estBadgeCle(c.cle_dotation)) return false
      if (!inclureInactifs && c.actif === false) return false
      if (commandables && !c.disponible_commande) return false
      return true
    })
    .sort((a, b) => String(a.nom || '').localeCompare(String(b.nom || ''), 'fr'))
}

export function variantesDe(cats, parentId, { inclureInactifs = false } = {}) {
  return (cats || [])
    .filter(c => {
      if (c.parent_id !== parentId) return false
      if (!inclureInactifs && c.actif === false) return false
      return true
    })
    .sort((a, b) => {
      const ia = TAILLES_STD.indexOf(a.variante)
      const ib = TAILLES_STD.indexOf(b.variante)
      if (ia >= 0 && ib >= 0) return ia - ib
      return String(a.variante || a.nom || '').localeCompare(String(b.variante || b.nom || ''), 'fr')
    })
}

/** Prix effectif : variante si renseigné, sinon parent. */
export function prixEffectif(article, parent) {
  const v = article?.prix_unitaire
  if (v != null && v !== '' && Number.isFinite(Number(v))) return Number(v)
  const p = parent?.prix_unitaire
  if (p != null && p !== '' && Number.isFinite(Number(p))) return Number(p)
  return 0
}

export function optionsTaillePourParent(cats, parentId) {
  const vars = variantesDe(cats, parentId)
  if (vars.length) {
    return vars.map(v => ({
      v: v.variante || v.nom,
      l: v.variante || v.nom,
      catalogue_id: v.id,
      prix: prixEffectif(v, (cats || []).find(c => c.id === parentId)),
    }))
  }
  // Pas de variantes : tailles libres standards (commande sur le parent).
  return TAILLES_STD.map(t => ({
    v: t,
    l: t,
    catalogue_id: parentId,
    prix: prixEffectif((cats || []).find(c => c.id === parentId)),
  }))
}

export function optionsArticlesCommande(cats) {
  return parentsVetements(cats, { commandables: true }).map(p => ({
    v: p.id,
    l: `${p.nom}${p.prix_unitaire != null ? ` · ${Number(p.prix_unitaire).toFixed(2)} €` : ''}`,
    cle: p.cle_dotation || 'autre',
    prix: Number(p.prix_unitaire) || 0,
  }))
}

export function payloadParentVetement({
  nom,
  cle_dotation = 'autre',
  prix_unitaire = null,
  disponible_commande = true,
  fournisseur_id = null,
  ref_fournisseur = null,
  actif = true,
}) {
  return {
    nom: String(nom || '').trim(),
    categorie: 'vêtement',
    mode: 'durable',
    nature: 'materiel',
    unite: 'pièce',
    stock_minimal: 0,
    stock_minimal_sacs: 0,
    gestion_lot: false,
    gestion_dlc: false,
    gestion_qr: false,
    parent_id: null,
    variante: null,
    dotation_personnel: true,
    cle_dotation: cle_dotation || 'autre',
    prix_unitaire: prix_unitaire === '' || prix_unitaire == null ? null : Number(prix_unitaire),
    disponible_commande: !!disponible_commande,
    fournisseur_id: fournisseur_id || null,
    ref_fournisseur: ref_fournisseur?.trim() || null,
    actif: actif !== false,
  }
}

export function payloadVarianteVetement(parent, variante, { prix_unitaire = null, actif = true } = {}) {
  const label = String(variante || '').trim()
  return {
    nom: `${parent.nom} — ${label}`,
    categorie: parent.categorie || 'vêtement',
    mode: 'durable',
    nature: 'materiel',
    unite: 'pièce',
    stock_minimal: 0,
    stock_minimal_sacs: 0,
    gestion_lot: false,
    gestion_dlc: false,
    gestion_qr: false,
    parent_id: parent.id,
    variante: label,
    dotation_personnel: true,
    cle_dotation: parent.cle_dotation,
    prix_unitaire: prix_unitaire === '' || prix_unitaire == null ? null : Number(prix_unitaire),
    disponible_commande: !!parent.disponible_commande,
    fournisseur_id: parent.fournisseur_id || null,
    actif: actif !== false,
  }
}
