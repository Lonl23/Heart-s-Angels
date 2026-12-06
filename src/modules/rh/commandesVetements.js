import { supabase } from '@/lib/supabase'
import {
  TYPES_VETEMENT,
  lblTypeVetement,
  prixIndicatifVetement,
  lblStatutCommandeVetement,
} from '@/modules/fiche/adhesionFiche'

export { TYPES_VETEMENT, lblTypeVetement, prixIndicatifVetement, lblStatutCommandeVetement }

export function montantLigne({ prix_unitaire, quantite, montant }) {
  if (montant != null && montant !== '') return Number(montant) || 0
  const pu = Number(prix_unitaire) || 0
  const q = Math.max(1, Number(quantite) || 1)
  return Math.round(pu * q * 100) / 100
}

export function fmtEuro(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString('fr-BE', { style: 'currency', currency: 'EUR' })
}

export function pillStatut(statut) {
  if (statut === 'demande') return { bg: '#E6F1FB', fg: '#185FA5' }
  if (statut === 'payee') return { bg: '#E8F6EE', fg: '#1B6B3A' }
  if (statut === 'commandee') return { bg: '#FFF4E5', fg: '#9A5B00' }
  if (statut === 'livree') return { bg: '#E8F6EE', fg: '#0E4A5A' }
  if (statut === 'annulee') return { bg: '#F7E8E8', fg: '#A32D2D' }
  return { bg: 'var(--bg-alt)', fg: 'var(--text-2)' }
}

export async function chargerCommandesVetements({ toutes, profileId } = {}) {
  let q = supabase
    .from('commandes_vetements')
    .select('*')
    .order('created_at', { ascending: false })
  if (!toutes && profileId) q = q.eq('profile_id', profileId)
  const { data, error } = await q
  if (error) throw error
  return data || []
}

export async function creerCommandeVetement({
  profile_id,
  type = 'polo',
  libelle = '',
  taille = '',
  quantite = 1,
  prix_unitaire,
  notes = '',
  created_by,
}) {
  const pu = prix_unitaire != null && prix_unitaire !== ''
    ? Number(prix_unitaire)
    : prixIndicatifVetement(type)
  const qte = Math.max(1, Math.min(20, Number(quantite) || 1))
  const montant = Math.round(pu * qte * 100) / 100
  const { data, error } = await supabase
    .from('commandes_vetements')
    .insert({
      profile_id,
      type,
      libelle: libelle || '',
      taille: taille || '',
      quantite: qte,
      prix_unitaire: pu,
      montant,
      notes: notes || '',
      statut: 'demande',
      created_by: created_by || profile_id,
    })
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function majCommandeVetement(id, patch) {
  const { data, error } = await supabase
    .from('commandes_vetements')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function annulerCommandeVetement(id) {
  return majCommandeVetement(id, { statut: 'annulee' })
}

export async function marquerPayee(id, paye_le = new Date().toISOString().slice(0, 10)) {
  return majCommandeVetement(id, { statut: 'payee', paye_le })
}

export async function marquerCommandee(id, commandee_le = new Date().toISOString().slice(0, 10)) {
  return majCommandeVetement(id, { statut: 'commandee', commandee_le })
}

export async function livrerCommandeVetement(id, livree_le = new Date().toISOString().slice(0, 10)) {
  const { data, error } = await supabase.rpc('livrer_commande_vetement', {
    p_id: id,
    p_livree_le: livree_le,
  })
  if (error) throw error
  if (data?.ok === false) throw new Error(data.error || 'Livraison impossible.')
  return data
}
