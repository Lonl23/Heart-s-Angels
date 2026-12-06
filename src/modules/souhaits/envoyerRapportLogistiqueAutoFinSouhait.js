import { supabase } from '@/lib/supabase'
import { envoyerRapportLogistique } from '@/lib/envoyerInvitation'
import { photoDataUrl } from './TerrainPhotos'
import {
  cheminsPhotosLogistique,
  htmlRapportLogistique,
  nomFichierRapport,
} from './rapportMissionHtml'
import {
  collecterDestinatairesLogistique,
  estSouhaitTestPourRapport,
} from './destinatairesAutoRapport'
import { fmtDatesSouhait } from './datesSouhait'
import { CHECKLISTS, itemsChecklistTous } from './missionSchema'

function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function sujetLogistique(souhait) {
  const qui = [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join(' ').trim() || 'Mission'
  const date = fmtDatesSouhait(souhait)
  return `Rapport logistique — ${qui}${date && date !== 'Date à définir' ? ` (${date})` : ''}`
}

function resumeTexte({ souhait, m, conso, notes }) {
  const qui = [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join(' ').trim() || 'Bénéficiaire'
  const lines = [
    `Rapport logistique — Heart’s Angels`,
    '',
    `Patient : ${qui}`,
    `Date : ${fmtDatesSouhait(souhait)}`,
    '',
  ]
  for (const v of m?.vecteurs || []) {
    const nom = [v.nom, v.plaque].filter(Boolean).join(' · ') || 'Véhicule'
    const dep = v.kms_depart != null && v.kms_depart !== '' ? String(v.kms_depart) : '—'
    const ret = v.kms_retour != null && v.kms_retour !== '' ? String(v.kms_retour) : '—'
    const ess = v.essence_pct != null && v.essence_pct !== '' ? `${v.essence_pct} %` : '—'
    lines.push(`${nom}`)
    lines.push(`  KM départ ${dep} · KM retour ${ret} · Essence ${ess}`)
    const vc = (m.vecteur_checklists || {})[v.id] || {}
    for (const [secId, def] of Object.entries(CHECKLISTS)) {
      const tous = itemsChecklistTous(secId, m)
      if (!tous.length) continue
      const faits = tous.filter(it => vc[secId]?.[it])
      lines.push(`  ${def.titre} : ${faits.length}/${tous.length}`)
    }
    lines.push('')
  }
  if ((conso || []).length) {
    lines.push('Consommables / O₂ :')
    for (const it of conso) {
      const extra = it.mode === 'oxygene' && it.pression_bar != null
        ? ` · ${it.pression_bar} bar`
        : (it.quantite != null && it.mode !== 'oxygene' ? ` · qté ${it.quantite}` : '')
      lines.push(`  - ${it.nom || ''}${extra}`)
    }
    lines.push('')
  }
  if (notes) {
    lines.push('Notes logistiques :')
    lines.push(notes)
    lines.push('')
  }
  lines.push('Le détail (photos, carrosserie, tickets) est en pièce jointe HTML et dans le dossier de l’application.')
  return lines.join('\n')
}

function resumeHtml({ souhait, m, conso, notes, lien }) {
  const qui = [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join(' ').trim() || 'Bénéficiaire'
  let body = `<p style="margin:0 0 12px">Bonjour,</p>`
  body += `<p style="margin:0 0 12px">Voici le <strong>rapport logistique</strong> de fin de mission pour <strong>${esc(qui)}</strong> (${esc(fmtDatesSouhait(souhait))}).</p>`
  body += '<ul style="margin:0 0 14px;padding-left:18px">'
  for (const v of m?.vecteurs || []) {
    const nom = [v.nom, v.plaque].filter(Boolean).join(' · ') || 'Véhicule'
    const dep = v.kms_depart != null && v.kms_depart !== '' ? String(v.kms_depart) : '—'
    const ret = v.kms_retour != null && v.kms_retour !== '' ? String(v.kms_retour) : '—'
    const ess = v.essence_pct != null && v.essence_pct !== '' ? `${v.essence_pct} %` : '—'
    body += `<li style="margin-bottom:8px"><strong>${esc(nom)}</strong><br/>KM départ ${esc(dep)} · KM retour ${esc(ret)} · Essence ${esc(ess)}</li>`
  }
  body += '</ul>'
  if ((conso || []).length) {
    body += '<p style="margin:0 0 6px"><strong>Consommables / O₂</strong></p><ul style="margin:0 0 14px;padding-left:18px">'
    for (const it of conso) {
      const extra = it.mode === 'oxygene' && it.pression_bar != null
        ? ` · ${it.pression_bar} bar`
        : (it.quantite != null && it.mode !== 'oxygene' ? ` · qté ${it.quantite}` : '')
      body += `<li>${esc(it.nom || '')}${esc(extra)}</li>`
    }
    body += '</ul>'
  }
  if (notes) {
    body += `<p style="margin:0 0 6px"><strong>Notes</strong></p><p style="margin:0 0 14px;white-space:pre-wrap">${esc(notes)}</p>`
  }
  body += `<p style="margin:0 0 12px">Le document détaillé est en pièce jointe (HTML). Dossier : <a href="${esc(lien)}">${esc(lien)}</a></p>`
  body += `<p style="margin:0;color:#8AA0A6;font-size:13px">Heart’s Angels ASBL — envoi automatique aux coordinateurs logistique et transport.</p>`
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head><body style="font-family:Georgia,serif;font-size:16px;line-height:1.55;color:#1a1a1a;padding:20px">${body}</body></html>`
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

/**
 * Envoi auto du rapport logistique aux coords logistique + transport.
 * Idempotent. Ignoré sur test / formation.
 */
export async function envoyerRapportLogistiqueAutoFinSouhait(souhaitId) {
  if (!souhaitId) return { ok: true, skipped: 'id' }

  const { data: souhait, error } = await supabase
    .from('souhaits')
    .select('id, statut, fictif, beneficiaire_prenom, beneficiaire_nom, date_souhaitee, date_fin, mission')
    .eq('id', souhaitId)
    .maybeSingle()
  if (error) return { ok: false, error: error.message }
  if (!souhait) return { ok: true, skipped: 'introuvable' }
  if (estSouhaitTestPourRapport(souhait)) return { ok: true, skipped: 'test' }
  if (souhait.mission?.rapport_logistique_auto_envoye_le) return { ok: true, skipped: 'deja' }

  const dests = await collecterDestinatairesLogistique(souhait)
  if (!dests.length) return { ok: true, skipped: 'pas_de_mail' }

  const [{ data: eq }, { data: so }, { data: stock }] = await Promise.all([
    supabase.from('souhait_personnel').select('*, profiles(prenom,nom,role)').eq('souhait_id', souhaitId),
    supabase.from('souhaits').select('mission').eq('id', souhaitId).single(),
    supabase.rpc('stock_conso_souhait', { p_souhait: souhaitId }),
  ])
  const m = so?.mission || souhait.mission || {}
  const conso = stock?.items || []
  const notes = m.rapport_observations || ''
  const equipe = eq || []

  const images = {}
  try {
    const chemins = cheminsPhotosLogistique(m)
    await Promise.all(chemins.map(async path => {
      images[path] = await photoDataUrl(path)
    }))
  } catch {
    /* photos optionnelles */
  }

  let htmlDoc
  try {
    const built = await htmlRapportLogistique({ s: souhait, m, equipe, conso, images, notes })
    htmlDoc = built.html
  } catch (e) {
    return { ok: false, error: e.message || String(e) }
  }

  // Si trop lourd (photos), renvoyer une version sans images.
  let htmlB64 = utf8ToBase64(htmlDoc)
  if (htmlB64.length > 5_500_000) {
    const builtLight = await htmlRapportLogistique({ s: souhait, m, equipe, conso, images: {}, notes })
    htmlDoc = builtLight.html
    htmlB64 = utf8ToBase64(htmlDoc)
  }

  const lien = `https://app.heartsangels.be/app/souhaits/${souhaitId}`
  const sujet = sujetLogistique(souhait)
  const texte = resumeTexte({ souhait, m, conso, notes })
  const htmlMail = resumeHtml({ souhait, m, conso, notes, lien })
  const nomFichier = nomFichierRapport(souhait, 'logistique')

  const envoyes = []
  const erreurs = []
  for (const d of dests) {
    const res = await envoyerRapportLogistique({
      souhaitId,
      email: d.email,
      destinatairePrenom: d.prenom,
      destinataireNom: d.nom,
      sujet,
      html: htmlMail,
      texte,
      pieces: [{
        nom_fichier: nomFichier,
        html_base64: htmlB64,
        content_type: 'text/html',
      }],
    })
    if (res.ok) envoyes.push(d)
    else erreurs.push({ email: d.email, error: res.error })
  }

  if (envoyes.length) {
    const { data: fresh } = await supabase.from('souhaits').select('mission').eq('id', souhaitId).maybeSingle()
    const mission = {
      ...(fresh?.mission || m || {}),
      rapport_logistique_auto_envoye_le: new Date().toISOString(),
      rapport_logistique_auto_destinataires: envoyes.map(d => d.email),
    }
    await supabase.from('souhaits').update({ mission }).eq('id', souhaitId)
  }

  if (!envoyes.length && erreurs.length) {
    return { ok: false, error: erreurs.map(e => `${e.email}: ${e.error}`).join(' · ') }
  }
  return { ok: true, envoyes, erreurs }
}
