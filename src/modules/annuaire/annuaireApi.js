import { supabase } from '@/lib/supabase'
import { emptyToNull, normaliserNiss } from './annuaireSchema'

function digitsTel(raw) {
  let s = String(raw || '').replace(/\D/g, '')
  if (s.startsWith('00')) s = s.slice(2)
  if (s.startsWith('32')) s = s.slice(2)
  if (s.startsWith('0')) s = s.slice(1)
  return s
}

function adresseOuNull(a) {
  if (!a || typeof a !== 'object') return null
  const t = [a.rue, a.numero, a.cp, a.localite, a.pays].some(x => String(x || '').trim())
  return t ? a : null
}

function identite(f) {
  const niss = normaliserNiss(f.niss)
  return {
    nom: emptyToNull(f.nom),
    prenom: emptyToNull(f.prenom),
    niss: niss || null,
    tel_gsm: emptyToNull(f.tel_gsm),
    tel_fixe: emptyToNull(f.tel_fixe),
    genre: emptyToNull(f.genre),
    date_naissance: emptyToNull(f.date_naissance),
    lien: emptyToNull(f.lien),
    telephone: emptyToNull(f.telephone) || emptyToNull(f.tel_gsm) || emptyToNull(f.tel_fixe),
  }
}

async function trouverBeneficiaire(f) {
  const niss = normaliserNiss(f.niss)
  if (niss) {
    const { data } = await supabase.from('annuaire').select('id,data,niss,genre')
      .eq('categorie', 'beneficiaire').eq('niss', niss).maybeSingle()
    if (data) return data
  }
  const nom = (f.nom || '').trim()
  const prenom = (f.prenom || '').trim()
  const ddn = emptyToNull(f.date_naissance)
  if (!nom || !prenom || !ddn) return null
  const { data } = await supabase.from('annuaire').select('id,data,niss,genre')
    .eq('categorie', 'beneficiaire')
    .ilike('nom', nom)
    .ilike('prenom', prenom)
    .eq('date_naissance', ddn)
    .limit(1)
  return data?.[0] || null
}

export async function upsertBeneficiaire(f, { created_by } = {}) {
  if (!emptyToNull(f.nom) && !emptyToNull(f.prenom)) return null
  const ident = identite(f)
  const dataExtra = {
    adresse: adresseOuNull(f.adresse),
    adresse_residence: adresseOuNull(f.adresse_residence),
    email: f.email || '',
    notes: f.notes || '',
    telephone: ident.telephone || '',
    tel_gsm: ident.tel_gsm || '',
    tel_fixe: ident.tel_fixe || '',
  }
  const existing = f.id
    ? (await supabase.from('annuaire').select('id,data,niss,genre').eq('id', f.id).maybeSingle()).data
    : await trouverBeneficiaire(f)
  if (existing?.id) {
    const rec = {
      ...ident,
      niss: ident.niss || existing.niss || null,
      genre: ident.genre || existing.genre || null,
      data: { ...(existing.data || {}), ...dataExtra },
    }
    const { error } = await supabase.from('annuaire').update(rec).eq('id', existing.id)
    if (error) throw error
    return existing.id
  }
  const { data, error } = await supabase.from('annuaire').insert({
    categorie: 'beneficiaire',
    ...ident,
    data: dataExtra,
    created_by: created_by || null,
  }).select('id').single()
  if (error && error.code === '23505') {
    const again = await trouverBeneficiaire(f)
    if (again) {
      await supabase.from('annuaire').update({
        ...ident,
        niss: ident.niss || again.niss || null,
        genre: ident.genre || again.genre || null,
        data: { ...(again.data || {}), ...dataExtra },
      }).eq('id', again.id)
      return again.id
    }
  }
  if (error) throw error
  return data?.id || null
}

export async function upsertContactRattache(beneficiaireId, f, { created_by } = {}) {
  if (!beneficiaireId || (!emptyToNull(f.nom) && !emptyToNull(f.prenom))) return null
  const ident = identite(f)
  const dataExtra = {
    adresse: adresseOuNull(f.adresse),
    adresse_residence: adresseOuNull(f.adresse_residence),
    email: f.email || '',
    lien: ident.lien || '',
    telephone: ident.telephone || '',
    tel_gsm: ident.tel_gsm || '',
    tel_fixe: ident.tel_fixe || '',
    institution_id: f.institution_id || null,
    institution_nom: f.institution_nom || '',
    lien_code: f.lien_code || '',
    lien_precision: f.lien_precision || '',
  }
  const nom = (f.nom || '').trim()
  const prenom = (f.prenom || '').trim()
  // Ne réutiliser f.id que s’il est déjà rattaché à CE bénéficiaire
  // (sinon on crée / retrouve une fiche pour le bénéficiaire courant).
  let existing = null
  if (f.id) {
    const { data } = await supabase.from('annuaire').select('id,data,niss,beneficiaire_id')
      .eq('id', f.id).maybeSingle()
    if (data && data.beneficiaire_id === beneficiaireId) existing = data
  }
  const niss = normaliserNiss(f.niss)
  if (!existing && niss) {
    const { data } = await supabase.from('annuaire').select('id,data,niss')
      .eq('categorie', 'accompagnant').eq('beneficiaire_id', beneficiaireId).eq('niss', niss).maybeSingle()
    existing = data
  }
  if (!existing && nom && prenom) {
    const q = supabase.from('annuaire').select('id,data,niss')
      .eq('categorie', 'accompagnant').eq('beneficiaire_id', beneficiaireId)
      .ilike('nom', nom).ilike('prenom', prenom).limit(1)
    const { data } = await q
    existing = data?.[0] || null
  }
  if (existing) {
    const { error } = await supabase.from('annuaire').update({
      ...ident,
      niss: ident.niss || existing.niss || null,
      data: { ...(existing.data || {}), ...dataExtra },
    }).eq('id', existing.id)
    if (error) throw error
    return existing.id
  }
  const { data, error } = await supabase.from('annuaire').insert({
    categorie: 'accompagnant',
    beneficiaire_id: beneficiaireId,
    ...ident,
    data: dataExtra,
    created_by: created_by || null,
  }).select('id').single()
  if (error) throw error
  return data?.id || null
}

export function ficheVersBeneficiaire(r) {
  if (!r) return {}
  const d = r.data || {}
  return {
    id: r.id,
    nom: r.nom || '',
    prenom: r.prenom || '',
    date_naissance: r.date_naissance ? String(r.date_naissance).slice(0, 10) : '',
    niss: r.niss || d.niss || '',
    tel_gsm: r.tel_gsm || d.tel_gsm || '',
    tel_fixe: r.tel_fixe || d.tel_fixe || '',
    genre: r.genre || d.genre || '',
    adresse: d.adresse || null,
    adresse_residence: d.adresse_residence || null,
    email: d.email || r.email || '',
    data: d,
  }
}

export function ficheVersContact(r) {
  if (!r) return {}
  const d = r.data || {}
  return {
    id: r.id,
    nom: r.nom || '',
    prenom: r.prenom || '',
    lien: r.lien || d.lien || '',
    lien_code: d.lien_code || '',
    lien_precision: d.lien_precision || '',
    date_naissance: r.date_naissance ? String(r.date_naissance).slice(0, 10) : '',
    niss: r.niss || d.niss || '',
    genre: r.genre || d.genre || '',
    tel_gsm: r.tel_gsm || d.tel_gsm || '',
    tel_fixe: r.tel_fixe || d.tel_fixe || '',
    adresse: d.adresse || null,
    adresse_residence: d.adresse_residence || null,
    email: d.email || '',
    telephone: r.telephone || d.telephone || '',
    institution_id: d.institution_id || r.institution_id || null,
    institution_nom: d.institution_nom || '',
    beneficiaire_id: r.beneficiaire_id || null,
  }
}

export async function listerBeneficiaires() {
  const { data, error } = await supabase.from('annuaire').select('*').eq('categorie', 'beneficiaire').order('nom')
  if (error) throw error
  return data || []
}

export async function listerContacts(beneficiaireId) {
  if (!beneficiaireId) return []
  const { data, error } = await supabase.from('annuaire').select('*')
    .eq('categorie', 'accompagnant').eq('beneficiaire_id', beneficiaireId).order('nom')
  if (error) throw error
  return data || []
}

/** Recherche large pour un demandeur (demande privée) : accompagnants + bénéficiaires. */
export async function chercherDemandeurs(q) {
  const texte = String(q || '').trim()
  const sel = 'id,nom,prenom,date_naissance,niss,genre,tel_gsm,tel_fixe,telephone,lien,categorie,data,beneficiaire_id'
  let query = supabase.from('annuaire').select(sel)
    .in('categorie', ['accompagnant', 'beneficiaire'])
    .order('nom')
    .limit(80)
  if (texte) {
    query = query.or(`nom.ilike.%${texte}%,prenom.ilike.%${texte}%`)
  }
  const { data, error } = await query
  if (error) throw error
  return data || []
}

/** Recherche contacts connus dans tout l’annuaire (accompagnants). */
export async function chercherContactsConnus(q) {
  const texte = String(q || '').trim()
  const sel = 'id,nom,prenom,date_naissance,niss,genre,tel_gsm,tel_fixe,telephone,lien,categorie,data,beneficiaire_id'
  let query = supabase.from('annuaire').select(sel)
    .eq('categorie', 'accompagnant')
    .order('nom')
    .limit(80)
  if (texte) {
    query = query.or(`nom.ilike.%${texte}%,prenom.ilike.%${texte}%`)
  }
  const { data, error } = await query
  if (error) throw error
  return data || []
}

export function telGeneralFiche(r) {
  if (!r) return ''
  const d = r.data || {}
  return r.telephone || r.tel_fixe || r.tel_gsm || d.telephone || d.tel_fixe || d.tel_gsm || ''
}

export async function listerPartenairesExternes() {
  const [{ data: fiches }, { data: orgs }] = await Promise.all([
    supabase.from('annuaire').select('*').in('categorie', ['institution', 'externe_souhait']).order('nom'),
    supabase.from('partenaires').select('*').eq('actif', true).order('nom'),
  ])
  const rows = []
  const seenOrg = new Set()
  for (const a of fiches || []) {
    rows.push({
      key: `a:${a.id}`,
      annuaire_id: a.id,
      partenaire_id: a.partenaire_id || null,
      nom: a.nom || '(sans nom)',
      categorie: a.categorie,
      tel: telGeneralFiche(a),
      email: a.data?.email || '',
      contact: a.data?.contact_personne || '',
      fiche: a,
    })
    if (a.partenaire_id) seenOrg.add(a.partenaire_id)
  }
  for (const p of orgs || []) {
    if (seenOrg.has(p.id) || rows.some(r => r.annuaire_id && r.annuaire_id === p.annuaire_id)) continue
    rows.push({
      key: `p:${p.id}`,
      annuaire_id: p.annuaire_id || null,
      partenaire_id: p.id,
      nom: p.nom,
      categorie: 'partenaire',
      tel: p.tel_general || p.contact_tel || '',
      email: p.email_general || p.contact_email || '',
      contact: p.contact_nom || '',
      fiche: null,
    })
  }
  return rows
}

export async function assurerPartenaireDepuisAnnuaire(fiche) {
  if (!fiche?.id) return null
  const d = fiche.data || {}
  const tel = telGeneralFiche(fiche)
  const email = emptyToNull(d.email)
  let q = supabase.from('partenaires').select('id').eq('annuaire_id', fiche.id).limit(1)
  const { data: byAnn } = await q
  let exist = byAnn?.[0]
  if (!exist && fiche.partenaire_id) {
    const { data: byId } = await supabase.from('partenaires').select('id').eq('id', fiche.partenaire_id).maybeSingle()
    exist = byId
  }
  if (!exist) {
    const { data: byNom } = await supabase.from('partenaires').select('id').ilike('nom', fiche.nom || '').limit(1)
    exist = byNom?.[0]
  }
  if (exist?.id) {
    await supabase.from('partenaires').update({
      nom: fiche.nom || undefined,
      tel_general: tel || null,
      email_general: email,
      contact_tel: tel || null,
      contact_email: email,
      contact_nom: emptyToNull(d.contact_personne),
      ville: emptyToNull(d.adresse?.localite),
      annuaire_id: fiche.id,
    }).eq('id', exist.id)
    await supabase.from('annuaire').update({ partenaire_id: exist.id }).eq('id', fiche.id)
    return exist.id
  }
  const { data, error } = await supabase.from('partenaires').insert({
    nom: fiche.nom || 'Institution',
    type: 'institution',
    ville: emptyToNull(d.adresse?.localite),
    contact_nom: emptyToNull(d.contact_personne),
    contact_email: email,
    contact_tel: tel || null,
    tel_general: tel || null,
    email_general: email,
    annuaire_id: fiche.id,
  }).select('id').single()
  if (error) throw error
  await supabase.from('annuaire').update({ partenaire_id: data.id }).eq('id', fiche.id)
  return data.id
}

export const TYPE_MEDICAL_DU_ROLE = {
  medecin: 'Médecin',
  infirmier: 'Infirmier',
  aide_soignant: 'Aide-soignant',
  psychologue: 'Psychologue',
  kine: 'Kiné',
}

export function roleDepuisTypeMedical(t) {
  const x = String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (x.startsWith('med')) return 'medecin'
  if (x.startsWith('inf')) return 'infirmier'
  if (x.includes('aide')) return 'aide_soignant'
  if (x.startsWith('psy')) return 'psychologue'
  if (x.startsWith('kin')) return 'kine'
  return ''
}

export function telFicheAnnuaire(r) {
  if (!r) return ''
  const d = r.data || {}
  return r.telephone || r.tel_gsm || r.tel_fixe || d.telephone || d.tel_gsm || d.tel_fixe || ''
}

export async function chercherContactsPluri(q = '') {
  const { data, error } = await supabase.rpc('chercher_contacts_pluri', { p_q: q || '' })
  if (error) throw error
  return Array.isArray(data) ? data : []
}

export function ficheVersPluri(r, role) {
  if (!r) return {}
  const d = r.data && typeof r.data === 'object' ? r.data : {}
  return {
    annuaire_id: r.id,
    prenom: r.prenom || '',
    nom: r.nom || '',
    tel: telFicheAnnuaire(r),
    tel2: d.tel2 || r.tel_fixe || '',
    tel3: d.tel3 || '',
    email: d.email || r.email || '',
    organisme: r.organisme || d.organisme || '',
    institution_id: r.institution_id || d.institution_id || null,
    role: role || roleDepuisTypeMedical(r.type_lib || d.type_medical) || 'infirmier',
  }
}

function memesChiffresTel(a, b) {
  const da = digitsTel(a)
  const db = digitsTel(b)
  return da.length >= 8 && da === db
}

export function correspondancePluriForte(fiche, { prenom, nom, tel }) {
  if (!fiche) return false
  if (memesChiffresTel(tel, telFicheAnnuaire(fiche))) return 'tel'
  const n1 = [prenom, nom].filter(Boolean).join(' ').trim().toLowerCase()
  const n2 = [fiche.prenom, fiche.nom].filter(Boolean).join(' ').trim().toLowerCase()
  if (n1 && n2 && n1 === n2) return 'nom'
  return false
}

export async function upsertContactMedical(f, { created_by } = {}) {
  const prenom = emptyToNull(f.prenom)
  const nom = emptyToNull(f.nom)
  const tel = emptyToNull(f.tel) || emptyToNull(f.telephone) || emptyToNull(f.tel_gsm)
  if (!prenom && !nom && !tel) throw new Error('Nom, prénom ou téléphone requis.')
  const typeMedical = f.type_medical || TYPE_MEDICAL_DU_ROLE[f.role] || ''
  const organisme = emptyToNull(f.organisme) || ''

  let existing = null
  if (f.id || f.annuaire_id) {
    const id = f.id || f.annuaire_id
    const { data } = await supabase.from('annuaire').select('*').eq('id', id).maybeSingle()
    existing = data
  }
  if (!existing && tel && digitsTel(tel).length >= 8) {
    const hits = await chercherContactsPluri(tel)
    existing = hits.find(r => memesChiffresTel(tel, telFicheAnnuaire(r))) || null
    if (existing?.id) {
      const { data } = await supabase.from('annuaire').select('*').eq('id', existing.id).maybeSingle()
      existing = data || existing
    }
  }

  const email = emptyToNull(f.email) || emptyToNull(f.email_general) || ''
  const tel2 = emptyToNull(f.tel2) || ''
  const tel3 = emptyToNull(f.tel3) || ''
  const institutionId = emptyToNull(f.institution_id) || null
  const dataExtra = {
    ...(existing?.data && typeof existing.data === 'object' ? existing.data : {}),
    type_medical: typeMedical || existing?.data?.type_medical || '',
    organisme,
    telephone: tel || '',
    tel_gsm: tel || existing?.tel_gsm || '',
    tel2,
    tel3,
    email: email || existing?.data?.email || '',
    institution_id: institutionId || existing?.data?.institution_id || '',
  }
  const rec = {
    prenom,
    nom,
    telephone: tel,
    tel_gsm: tel || existing?.tel_gsm || null,
    institution_id: institutionId || existing?.institution_id || null,
    data: dataExtra,
  }

  if (existing?.id) {
    const { error } = await supabase.from('annuaire').update(rec).eq('id', existing.id)
    if (error) throw error
    return existing.id
  }

  const { data, error } = await supabase.from('annuaire').insert({
    categorie: 'medical',
    ...rec,
    created_by: created_by || null,
  }).select('id').single()
  if (error) throw error
  return data?.id || null
}

export async function upsertInstitution(f, { created_by } = {}) {
  const nom = emptyToNull(f.nom)
  if (!nom) throw new Error('Nom de l’institution requis.')
  const tel = emptyToNull(f.telephone) || emptyToNull(f.tel_general)
  const email = emptyToNull(f.email) || emptyToNull(f.email_general)
  const data = {
    ...(typeof f.data === 'object' && f.data ? f.data : {}),
    type_institution: f.type_institution || '',
    email: email || '',
    telephone: tel || '',
    adresse: adresseOuNull(f.adresse),
    notes: f.notes || '',
    contact_personne: f.contact_personne || '',
  }
  const rec = {
    categorie: f.categorie === 'externe_souhait' ? 'externe_souhait' : 'institution',
    nom,
    telephone: tel,
    tel_fixe: tel,
    data,
  }
  if (f.id) {
    const { error } = await supabase.from('annuaire').update(rec).eq('id', f.id)
    if (error) throw error
    const { data: row } = await supabase.from('annuaire').select('*').eq('id', f.id).single()
    const pid = await assurerPartenaireDepuisAnnuaire(row)
    return { id: f.id, partenaire_id: pid }
  }
  const { data: row, error } = await supabase.from('annuaire').insert({
    ...rec, created_by: created_by || null,
  }).select('*').single()
  if (error) throw error
  const pid = await assurerPartenaireDepuisAnnuaire(row)
  return { id: row.id, partenaire_id: pid }
}

export async function upsertPointContact(institutionId, f, { created_by } = {}) {
  if (!institutionId) return null
  const ident = identite(f)
  const dataExtra = {
    fonction: f.fonction || f.lien || '',
    email: f.email || '',
    telephone: ident.telephone || '',
    tel_gsm: ident.tel_gsm || '',
    tel_fixe: ident.tel_fixe || '',
  }
  const rec = {
    categorie: 'point_contact',
    institution_id: institutionId,
    ...ident,
    lien: emptyToNull(f.fonction) || emptyToNull(f.lien),
    data: dataExtra,
  }
  if (f.id) {
    const { error } = await supabase.from('annuaire').update(rec).eq('id', f.id)
    if (error) throw error
    return f.id
  }
  const { data, error } = await supabase.from('annuaire').insert({
    ...rec, created_by: created_by || null,
  }).select('id').single()
  if (error) throw error
  return data?.id || null
}

