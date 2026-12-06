import { supabase } from '@/lib/supabase'
import { estSouhaitDemo } from './statuts'

/** Souhait de test / formation : pas d’envoi auto. */
export function estSouhaitTestPourRapport(souhait) {
  return !!(souhait?.fictif || souhait?.mission?.demo_cle || estSouhaitDemo(souhait))
}

function emailOk(v) {
  return String(v || '').trim().includes('@')
}

function normNom(...parts) {
  return parts.filter(Boolean).join(' ').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

function estGoffin(prenom, nom, label) {
  return /\bgoffin\b/i.test(normNom(prenom, nom, label))
}

/**
 * Destinataires automatiques : Dr Goffin + équipe de soins du souhait,
 * uniquement si un e-mail est déjà encodé. Pas de famille / proches.
 */
export async function collecterDestinatairesAutoRapport(souhaitId, souhait) {
  if (!souhaitId || estSouhaitTestPourRapport(souhait)) return []

  const out = []
  const push = (row) => {
    const email = String(row.email || '').trim()
    if (!emailOk(email)) return
    out.push({
      prenom: String(row.prenom || '').trim() || 'Destinataire',
      nom: String(row.nom || '').trim() || 'Rapport',
      email,
      label: row.label || [row.prenom, row.nom].filter(Boolean).join(' ') || email,
      motif: row.motif || 'auto',
    })
  }

  const pluri = Array.isArray(souhait?.mission?.equipe_pluri) ? souhait.mission.equipe_pluri : []
  const ids = pluri.map(p => p.annuaire_id).filter(Boolean)
  let emailParId = {}
  if (ids.length) {
    const { data: rows } = await supabase.from('annuaire').select('id, data').in('id', ids)
    for (const r of rows || []) {
      const em = String(r?.data?.email || '').trim()
      if (emailOk(em)) emailParId[r.id] = em
    }
  }

  for (const p of pluri) {
    const email = String(p.email || emailParId[p.annuaire_id] || '').trim()
    if (!emailOk(email)) continue
    const goffin = estGoffin(p.prenom, p.nom, p.organisme)
    push({
      prenom: p.prenom || (goffin ? 'Françoise' : ''),
      nom: p.nom || (goffin ? 'Goffin' : p.role || 'Soins'),
      email,
      label: [p.prenom, p.nom, p.organisme || p.role].filter(Boolean).join(' '),
      motif: goffin ? 'goffin' : 'equipe_soins',
    })
  }

  const { data: extras } = await supabase
    .from('souhait_contacts_extra')
    .select('id, libelle, nom, email, telephone')
    .eq('souhait_id', souhaitId)

  for (const e of extras || []) {
    const email = String(e.email || '').trim()
    if (!emailOk(email)) continue
    const lib = String(e.libelle || '')
    const goffin = estGoffin('', e.nom, lib)
    const soins = /(soins|équipe|equipe|institution|infirm|médecin|medecin)/i.test(lib)
    if (!goffin && !soins) continue
    const parts = String(e.nom || '').trim().split(/\s+/)
    push({
      prenom: parts[0] || (goffin ? 'Françoise' : lib) || '',
      nom: parts.slice(1).join(' ') || (goffin ? 'Goffin' : ''),
      email,
      label: lib || e.nom || email,
      motif: goffin ? 'goffin' : 'equipe_soins',
    })
  }

  // Déduplique par e-mail (priorité Goffin).
  const byEmail = new Map()
  for (const d of out) {
    const k = d.email.toLowerCase()
    const prev = byEmail.get(k)
    if (!prev || (d.motif === 'goffin' && prev.motif !== 'goffin')) byEmail.set(k, d)
  }
  return [...byEmail.values()]
}

const ROLES_LOG_TRANSPORT = new Set([
  'resp_logistique', 'resp_logistique_adjoint',
  'coord_transport', 'coord_transport_adjoint',
])

/**
 * Coordinateurs logistique + transport (et adjoints), si e-mail encodé.
 * Pas d’envoi sur souhait de test / formation.
 */
export async function collecterDestinatairesLogistique(souhait) {
  if (estSouhaitTestPourRapport(souhait)) return []

  const { data, error } = await supabase.rpc('emails_coords_logistique_transport')
  if (error) {
    // Repli : lecture profiles côté client (RLS RH).
    const { data: rows } = await supabase
      .from('profiles')
      .select('id, prenom, nom, email, fiche, actif, role')
      .neq('role', 'partenaire')
    const out = []
    for (const p of rows || []) {
      if (p.actif === false) continue
      const roles = Array.isArray(p.fiche?.roles_asbl) ? p.fiche.roles_asbl : []
      const role = roles.find(r => ROLES_LOG_TRANSPORT.has(r))
      if (!role) continue
      const email = String(p.email || '').trim()
      if (!emailOk(email)) continue
      out.push({
        prenom: String(p.prenom || '').trim() || 'Coordinateur',
        nom: String(p.nom || '').trim() || 'Logistique',
        email,
        label: [p.prenom, p.nom].filter(Boolean).join(' ') || email,
        motif: role,
      })
    }
    return dedupeEmail(out)
  }

  return dedupeEmail((data || []).map(r => ({
    prenom: String(r.prenom || '').trim() || 'Coordinateur',
    nom: String(r.nom || '').trim() || 'Logistique',
    email: String(r.email || '').trim(),
    label: [r.prenom, r.nom].filter(Boolean).join(' ') || r.email,
    motif: r.role_asbl || 'logistique',
  })).filter(d => emailOk(d.email)))
}

function dedupeEmail(list) {
  const by = new Map()
  for (const d of list || []) {
    const k = String(d.email || '').toLowerCase()
    if (!k) continue
    if (!by.has(k)) by.set(k, d)
  }
  return [...by.values()]
}
