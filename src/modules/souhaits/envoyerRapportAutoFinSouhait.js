import { supabase } from '@/lib/supabase'
import { envoyerRapportMedical } from '@/lib/envoyerInvitation'
import {
  htmlEmailRapportMedical, texteEmailRapportMedical, sujetRapportMedical,
} from './rapportMedicalExport.js'
import { genererPdfRapportMedical } from './rapportMedicalPdf.js'
import { injectionsDetresse } from './missionSchema'
import { stupefiantsMission } from './stupefiantsSchema'
import { genererPdfStupefiantsInstitutions, NOM_PDF_STUPS_INSTITUTIONS } from './stupefiantsInstitutionsPdf'
import {
  collecterDestinatairesAutoRapport,
  estSouhaitTestPourRapport,
} from './destinatairesAutoRapport'

function bytesToBase64(bytes) {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

/**
 * Envoi automatique du rapport médical à la fin du souhait
 * (Dr Goffin + équipe de soins si e-mails encodés). Idempotent.
 * Ne fait rien sur les souhaits de test / formation.
 */
export async function envoyerRapportAutoFinSouhait(souhaitId) {
  if (!souhaitId) return { ok: true, skipped: 'id' }

  const { data: souhait, error } = await supabase
    .from('souhaits')
    .select('id, statut, fictif, beneficiaire_prenom, beneficiaire_nom, date_souhaitee, date_fin, mission, notes_medicales')
    .eq('id', souhaitId)
    .maybeSingle()
  if (error) return { ok: false, error: error.message }
  if (!souhait) return { ok: true, skipped: 'introuvable' }
  if (estSouhaitTestPourRapport(souhait)) return { ok: true, skipped: 'test' }
  if (souhait.mission?.rapport_auto_envoye_le) return { ok: true, skipped: 'deja' }

  const dests = await collecterDestinatairesAutoRapport(souhaitId, souhait)
  if (!dests.length) return { ok: true, skipped: 'pas_de_mail' }

  const [{ data: cibles }, { data: notes }, { data: meds }] = await Promise.all([
    supabase.from('souhait_dar_cibles')
      .select('id, probleme, donnee, action, resultat, created_at, updated_at, auteur_id, profiles:auteur_id(prenom, nom)')
      .eq('souhait_id', souhaitId)
      .order('created_at', { ascending: true }),
    supabase.from('souhait_dar')
      .select('id, genre, texte, created_at, auteur_id, profiles:auteur_id(prenom, nom)')
      .eq('souhait_id', souhaitId)
      .eq('genre', 'note')
      .order('created_at', { ascending: true }),
    supabase.from('souhait_medicaments').select('*').eq('souhait_id', souhaitId),
  ])

  const dar = (notes || []).map(r => ({
    ...r,
    auteur_prenom: r.profiles?.prenom,
    auteur_nom: r.profiles?.nom,
  }))
  const sujet = sujetRapportMedical(souhait)
  const stups = stupefiantsMission(souhait?.mission)

  const optsBase = {
    souhait,
    dar,
    cibles: cibles || [],
    meds: meds || [],
    injections: injectionsDetresse(souhait?.mission),
  }

  let piecesCommunes = null
  try {
    const first = dests[0]
    const opts = { ...optsBase, destinatairePrenom: first.prenom, destinataireNom: first.nom }
    const pdf = await genererPdfRapportMedical(opts)
    piecesCommunes = [{ nom_fichier: pdf.nom_fichier, pdf_base64: bytesToBase64(pdf.bytes) }]
    if (stups.lignes.length) {
      const bytes = await genererPdfStupefiantsInstitutions({ souhait, stups })
      piecesCommunes.push({ nom_fichier: NOM_PDF_STUPS_INSTITUTIONS, pdf_base64: bytesToBase64(bytes) })
    }
  } catch (e) {
    return { ok: false, error: e.message || String(e) }
  }

  const envoyes = []
  const erreurs = []
  for (const d of dests) {
    const opts = { ...optsBase, destinatairePrenom: d.prenom, destinataireNom: d.nom, nPieces: piecesCommunes.length }
    const res = await envoyerRapportMedical({
      souhaitId,
      email: d.email,
      destinatairePrenom: d.prenom,
      destinataireNom: d.nom,
      sujet,
      html: htmlEmailRapportMedical(opts),
      texte: texteEmailRapportMedical(opts),
      pieces: piecesCommunes,
    })
    if (res.ok) envoyes.push(d)
    else erreurs.push({ email: d.email, error: res.error })
  }

  if (envoyes.length) {
    const { data: fresh } = await supabase.from('souhaits').select('mission').eq('id', souhaitId).maybeSingle()
    const mission = {
      ...(fresh?.mission || souhait.mission || {}),
      rapport_auto_envoye_le: new Date().toISOString(),
      rapport_auto_destinataires: envoyes.map(d => d.email),
    }
    await supabase.from('souhaits').update({ mission }).eq('id', souhaitId)
  }

  if (!envoyes.length && erreurs.length) {
    return { ok: false, error: erreurs.map(e => `${e.email}: ${e.error}`).join(' · ') }
  }
  return { ok: true, envoyes, erreurs }
}
