import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { LIB_ACTION, lblCleJournal, heureJournal } from './journalLabels'

function csvCell(s) {
  const t = String(s ?? '')
  if (/[";,\n\r]/.test(t)) return `"${t.replace(/"/g, '""')}"`
  return t
}

/** Helvetica WinAnsi : hors jeu → ASCII sûr (évite crash PDF). */
function winAnsi(s) {
  return String(s ?? '')
    .replace(/[\u2018\u2019\u02BC\u2019]/g, "'")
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

function detailTexte(r) {
  if (r.action === 'modification' && Array.isArray(r.detail?.cles)) {
    return r.detail.cles.map(lblCleJournal).join(', ')
  }
  if (r.action === 'entree' && r.detail?.a) return `Ouverture ${heureJournal(r.detail.a)}`
  if (r.action === 'sortie' && (r.detail?.de || r.detail?.a)) {
    return `Session ${heureJournal(r.detail.de)} -> ${heureJournal(r.detail.a)}`
  }
  return ''
}

function telechargerBlob(blob, nom) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nom
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

function slugDate() {
  return new Date().toISOString().slice(0, 10)
}

function nomFichier(souhait, ext) {
  const p = [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join('-')
    || 'dossier'
  const clean = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  return `journal-dossier-${clean}-${slugDate()}.${ext}`
}

/** CSV compatible Excel (séparateur ; + BOM). */
export function exporterJournalExcel(rows, souhait) {
  const header = ['Date', 'Action', 'Personne', 'Détail']
  const lignes = [header.map(csvCell).join(';')]
  for (const r of rows || []) {
    lignes.push([
      heureJournal(r.created_at),
      LIB_ACTION[r.action] || r.action,
      r.personne || '',
      detailTexte(r),
    ].map(csvCell).join(';'))
  }
  const blob = new Blob(['\ufeff', lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const nom = nomFichier(souhait, 'csv')
  telechargerBlob(blob, nom)
  return nom
}

/** PDF du journal d’accès / modifications. */
export async function exporterJournalPdf(rows, souhait) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ink = rgb(0.08, 0.1, 0.12)
  const muted = rgb(0.35, 0.38, 0.4)
  const pageW = 595.28
  const pageH = 841.92
  let page = pdf.addPage([pageW, pageH])
  let y = pageH - 48

  const draw = (text, x, yy, size = 9, f = font, color = ink) => {
    page.drawText(winAnsi(text).slice(0, 120), { x, y: yy, size, font: f, color })
  }

  const titulaire = [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join(' ')
    || 'Dossier preparation'
  draw('Heart\'s Angels — Journal d\'acces au dossier', 40, y, 13, bold)
  y -= 16
  draw(`Beneficiaire : ${titulaire}`, 40, y, 10, bold)
  y -= 12
  if (souhait?.date_souhaitee) {
    draw(`Date souhaitee : ${String(souhait.date_souhaitee).slice(0, 10)}`, 40, y, 9, font, muted)
    y -= 12
  }
  draw(`Exporte le ${heureJournal(new Date().toISOString())} · ${rows?.length || 0} evenement(s)`, 40, y, 8, font, muted)
  y -= 18

  draw('Date', 40, y, 8, bold)
  draw('Action', 145, y, 8, bold)
  draw('Personne', 265, y, 8, bold)
  draw('Detail', 380, y, 8, bold)
  y -= 4
  page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.5, color: muted })
  y -= 12

  for (const r of rows || []) {
    if (y < 50) {
      page = pdf.addPage([pageW, pageH])
      y = pageH - 48
    }
    draw(heureJournal(r.created_at), 40, y, 8)
    draw(LIB_ACTION[r.action] || r.action, 145, y, 8)
    draw(r.personne || '-', 265, y, 8)
    const det = detailTexte(r)
    if (det) draw(det, 380, y, 7, font, muted)
    y -= 13
  }

  if (!rows?.length) {
    draw('Aucune trace.', 40, y, 9, font, muted)
  }

  const bytes = await pdf.save()
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const nom = nomFichier(souhait, 'pdf')
  telechargerBlob(blob, nom)
  return nom
}
