import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { fmtDatesSouhait } from './datesSouhait'
import { lblRoleMission } from '@/modules/fiche/ficheSchema'
import { CHECKLISTS, itemsChecklistTous } from './missionSchema'

function winAnsi(s) {
  return String(s ?? '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u2190\u2192\u2194\u21D2\u21A6]/g, '->')
    .replace(/\u2022|\u00B7|\u2024/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/\u0153/g, 'oe')
    .replace(/\u0152/g, 'OE')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '?')
}

function wrap(font, text, size, maxW) {
  const words = winAnsi(text).split(/\s+/).filter(Boolean)
  if (!words.length) return ['']
  const lines = []
  let cur = words[0]
  for (let i = 1; i < words.length; i++) {
    const trial = `${cur} ${words[i]}`
    if (font.widthOfTextAtSize(trial, size) <= maxW) cur = trial
    else {
      lines.push(cur)
      cur = words[i]
    }
  }
  lines.push(cur)
  return lines
}

function nomFichierPdf(souhait) {
  const p = [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join('-')
    || 'mission'
  const clean = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  const d = String(souhait?.date_souhaitee || '').slice(0, 10) || new Date().toISOString().slice(0, 10)
  return `Rapport-logistique-${clean}-${d}.pdf`
}

function deltaKm(depart, retour) {
  const a = Number(depart)
  const b = Number(retour)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  return Math.round(b - a)
}

function resumeCarrosserie(snap) {
  const marks = (snap?.marks || []).filter(mk => mk && !mk.ancien)
  if (snap?.confirme && !marks.length) return 'Confirme sans degat nouveau'
  if (!marks.length) return 'Non renseigne'
  return `${marks.length} zone(s) : ${marks.map(mk => mk.zoneLabel || mk.zoneId || mk.vue || 'Zone').join(', ')}`
}

/**
 * PDF rapport logistique (km, checklists, carrosserie, conso/O2, essence, notes).
 * @returns {Promise<{ bytes: Uint8Array, nom_fichier: string }>}
 */
export async function genererPdfRapportLogistique({
  souhait, m, equipe = [], conso = [], notes = '',
} = {}) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ink = rgb(0.08, 0.1, 0.12)
  const muted = rgb(0.35, 0.38, 0.4)
  const accent = rgb(0.05, 0.29, 0.35)
  const pageW = 595.28
  const pageH = 841.92
  const margin = 48
  const maxW = pageW - margin * 2
  let page = pdf.addPage([pageW, pageH])
  let y = pageH - margin

  const newPage = () => {
    page = pdf.addPage([pageW, pageH])
    y = pageH - margin
  }
  const ensure = (need) => {
    if (y - need < margin) newPage()
  }
  const drawLine = (text, size = 10, f = font, color = ink) => {
    const lines = wrap(f, text, size, maxW)
    for (const line of lines) {
      ensure(size + 4)
      page.drawText(line.slice(0, 220), { x: margin, y: y - size, size, font: f, color })
      y -= size + 3
    }
  }
  const heading = (t) => {
    y -= 8
    drawLine(t, 11, bold, accent)
    y -= 2
  }
  const line = (t) => drawLine(t, 9.5, font, ink)

  const patient = [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join(' ').trim()
    || 'Beneficiaire'
  const dateTxt = fmtDatesSouhait(souhait)

  drawLine("Heart's Angels — Rapport logistique", 11, bold, accent)
  y -= 2
  drawLine(patient, 14, bold, ink)
  if (dateTxt && dateTxt !== 'Date a definir' && dateTxt !== 'Date à définir') {
    drawLine(dateTxt, 10, font, muted)
  }
  drawLine('Fin de mission — km, vehicule, checklists, conso, O2, essence', 9, font, muted)
  y -= 4

  heading('Mission')
  line(`Patient : ${patient}`)
  if (dateTxt) line(`Date : ${dateTxt}`)
  if (m?.demarre_le) line(`Demarre : ${new Date(m.demarre_le).toLocaleString('fr-BE')}`)
  if (m?.cloture_le) line(`Cloture : ${new Date(m.cloture_le).toLocaleString('fr-BE')}`)

  heading('Equipage')
  if (!(equipe || []).length) line('Aucun volontaire affecte.')
  for (const e of equipe || []) {
    const vec = (m?.vecteurs || []).find(v => v.id === e.vecteur_id)
    const role = lblRoleMission(e.role_mission) || e.role_mission || ''
    const nom = `${e.profiles?.prenom || ''} ${e.profiles?.nom || ''}`.trim() || '—'
    line(`${nom} — ${[role, vec?.nom, vec?.plaque].filter(Boolean).join(' · ') || '—'}`)
  }

  for (const v of m?.vecteurs || []) {
    const titre = [v.nom, v.type_transport, v.plaque].filter(Boolean).join(' · ') || 'Vehicule'
    heading(titre)
    const crew = (equipe || []).filter(e => e.vecteur_id === v.id)
    if (crew.length) {
      line(crew.map(e => `${e.profiles?.prenom || ''} ${e.profiles?.nom || ''}`.trim()).filter(Boolean).join(' · '))
    }
    line(`KM depart : ${v.kms_depart != null && v.kms_depart !== '' ? v.kms_depart : '—'}`)
    line(`KM retour : ${v.kms_retour != null && v.kms_retour !== '' ? v.kms_retour : '—'}`)
    const dKm = deltaKm(v.kms_depart, v.kms_retour)
    if (dKm != null) line(`KM parcourus : ${dKm}`)
    line(`Essence au depart : ${v.essence_pct != null && v.essence_pct !== '' ? `${v.essence_pct} %` : '—'}`)

    const vc = (m.vecteur_checklists || {})[v.id] || {}
    const photos = (m.terrain_photos || {})[v.id] || {}
    y -= 2
    drawLine('Checklists', 10, bold, ink)
    let anyCheck = false
    for (const [secId, def] of Object.entries(CHECKLISTS)) {
      const tous = itemsChecklistTous(secId, m)
      if (!tous.length) continue
      anyCheck = true
      const faits = tous.filter(it => vc[secId]?.[it])
      line(`${def.titre} : ${faits.length}/${tous.length}${faits.length ? ` — ${faits.join(', ')}` : ''}`)
    }
    if (!anyCheck) line('Aucune checklist.')

    y -= 2
    drawLine('Carrosserie / degats', 10, bold, ink)
    line(`Depart : ${resumeCarrosserie(photos.carrosserie_depart)}`)
    line(`Retour : ${resumeCarrosserie(photos.carrosserie_retour)}`)

    const matin = photos.ticket_carburant_matin
    const soir = photos.ticket_carburant
    y -= 2
    drawLine('Essence — plein / carte / tickets', 10, bold, ink)
    if (!matin && !soir) line('Aucun plein enregistre.')
    else {
      if (matin?.carte_essence) line('Plein du matin : carte essence')
      else if (matin?.path) line(`Plein du matin : ticket${matin.montant != null && matin.montant !== '' ? ` · ${matin.montant} EUR` : ''}`)
      if (soir?.carte_essence) line('Plein du retour : carte essence')
      else if (soir?.path) line(`Plein du retour : ticket${soir.montant != null && soir.montant !== '' ? ` · ${soir.montant} EUR` : ''}`)
    }
  }

  heading('Consommables et O2')
  if (!(conso || []).length) line('Aucun consommable / O2 enregistre.')
  else {
    for (const it of conso) {
      const extra = it.mode === 'oxygene' && it.pression_bar != null
        ? ` · ${it.pression_bar} bar (O2)`
        : (it.quantite != null && it.mode !== 'oxygene' ? ` · qte ${it.quantite}` : '')
      line(`${it.nom || '—'}${extra}`)
    }
  }

  if (notes) {
    heading('Notes logistiques')
    for (const bloc of String(notes).split(/\n+/)) {
      if (bloc.trim()) line(bloc.trim())
    }
  }

  ensure(28)
  y -= 12
  drawLine("Heart's Angels ASBL — Rapport logistique interne", 8, font, muted)

  const bytes = await pdf.save()
  return { bytes, nom_fichier: nomFichierPdf(souhait) }
}
