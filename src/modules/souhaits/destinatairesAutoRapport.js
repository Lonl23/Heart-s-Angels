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
