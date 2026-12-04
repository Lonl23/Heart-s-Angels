import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import {
  htmlRapportMedical,
  texteRapportMedical,
  sujetRapportMedical,
  nomBeneficiaire,
} from './rapportMedicalExport.js'

/** Helvetica WinAnsi : hors jeu → ASCII sûr. */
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
    || 'beneficiaire'
  const clean = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  const d = String(souhait?.date_souhaitee || '').slice(0, 10) || new Date().toISOString().slice(0, 10)
  return `Rapport-medical-${clean}-${d}.pdf`
}

/**
 * PDF du rapport médical (contenu = même source que l’HTML, sans images base64).
 * @returns {Promise<{ bytes: Uint8Array, nom_fichier: string }>}
 */
export async function genererPdfRapportMedical(opts = {}) {
  const html = htmlRapportMedical(opts)
  const texte = texteRapportMedical(html)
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
      page.drawText(line.slice(0, 200), { x: margin, y: y - size, size, font: f, color })
      y -= size + 3
    }
  }

  drawLine(sujetRapportMedical(opts.souhait), 11, bold, rgb(0.64, 0.18, 0.18))
  y -= 4
  drawLine(`Rapport medical — ${nomBeneficiaire(opts.souhait)}`, 14, bold, accent)
  y -= 6
  drawLine('DOCUMENT MEDICAL STRICTEMENT CONFIDENTIEL', 9, bold, muted)
  y -= 8

  const blocs = String(texte || '').split(/\n+/)
  for (const brut of blocs) {
    const line = brut.trim()
    if (!line) {
      y -= 4
      continue
    }
    // Titres approximatifs (sections exportées en texte)
    const isHeading = /^(Rapport médical|Transmissions|Traitements|Notes|Protocole|Récit|Registre|Consentements|Informations|Souhait)/i.test(line)
      || /^[A-ZÉÈÊÀÂÙÛÔÎÏÇ][A-ZÉÈÊÀÂÙÛÔÎÏÇ '\-]{8,}$/.test(line)
    if (isHeading) {
      y -= 6
      drawLine(line, 11, bold, accent)
    } else {
      drawLine(line, 9.5, font, ink)
    }
  }

  ensure(28)
  y -= 10
  drawLine("Heart's Angels ASBL — Secret professionnel", 8, font, muted)

  const bytes = await pdf.save()
  return { bytes, nom_fichier: nomFichierPdf(opts.souhait) }
}
