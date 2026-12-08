import { escHtml, htmlDocumentA4, imprimerHtml, telechargerHtml } from '@/modules/souhaits/documentA4'
import { nomPersonne } from './organigrammeArbre'

const CSS_ORG = `
  .org-titre { font-family: Georgia, serif; font-size: 18px; font-weight: 700; color: #0E4A5A; margin: 0 0 4px; }
  .org-sous { font-size: 11px; color: #6A7F84; margin: 0 0 14px; }
  .org-bloc { margin: 0 0 10px; padding: 8px 10px; border: 1px solid #E3EBEC; border-radius: 8px; break-inside: avoid; }
  .org-nom { font-size: 12.5px; font-weight: 700; color: #243033; }
  .org-role { font-size: 11px; color: #0E4A5A; margin-top: 2px; }
  .org-nx { font-size: 10px; color: #8CA0A3; margin-top: 2px; }
  .org-contact { font-size: 10px; color: #4A5C60; margin-top: 3px; }
  .org-chaine { font-size: 9.5px; color: #8CA0A3; margin-bottom: 3px; }
  .org-pied { margin-top: 16px; font-size: 9px; color: #8CA0A3; border-top: 1px solid #E3EBEC; padding-top: 8px; }
`

function aplatir(arbre) {
  const lignes = []
  function walk(noeuds, chaine) {
    for (const n of noeuds || []) {
      const p = n.gens[0]
      lignes.push({ p, chaine })
      walk(n.enfants, [nomPersonne(p), ...chaine])
    }
  }
  walk(arbre, [])
  return lignes
}

function blocPersonne(p, chaine) {
  let html = '<div class="org-bloc">'
  if (chaine?.length) {
    html += `<div class="org-chaine">${escHtml(['Volontaire (N)', ...[...chaine].reverse()].join(' → '))}</div>`
  }
  const nomAffiche = p.estMedecin
    ? `Dr ${`${p.prenom || ''} ${p.nom || ''}`.trim()}`.trim()
    : `${p.prenom || ''} ${p.nom || ''}`.trim()
  html += `<div class="org-nom">${escHtml(nomAffiche)}</div>`
  for (const l of p.labels || []) {
    html += `<div class="org-role">${escHtml(l)}</div>`
  }
  if (p.niveau > 0) html += `<div class="org-nx">N+${p.niveau}</div>`
  const contacts = [p.telephone, p.email].filter(Boolean).join(' · ')
  if (contacts) html += `<div class="org-contact">${escHtml(contacts)}</div>`
  html += '</div>'
  return html
}

export async function htmlOrganigramme(arbre) {
  const date = new Date().toLocaleDateString('fr-BE')
  const lignes = aplatir(arbre)
  let body = `<h1 class="org-titre">Organigramme Heart's Angels</h1>`
  body += `<p class="org-sous">Mis à jour le ${escHtml(date)} — titres selon la civilité de la fiche (Madame → forme féminine).</p>`
  if (!lignes.length) {
    body += '<p class="org-sous">Organigramme vide.</p>'
  } else {
    body += lignes.map(({ p, chaine }) => blocPersonne(p, chaine)).join('')
  }
  body += `<div class="org-pied">Heart's Angels ASBL — document interne. Le volontaire est le N ; N+1 / N+2 selon la place dans l'arbre.</div>`
  const titre = "Organigramme Heart's Angels"
  return { titre, html: await htmlDocumentA4(titre, body, CSS_ORG) }
}

export function nomFichierOrganigramme() {
  const d = new Date().toISOString().slice(0, 10)
  return `Organigramme-Hearts-Angels-${d}.html`
}

export async function ouvrirOrganigrammePdf(arbre, setApercu) {
  const { html } = await htmlOrganigramme(arbre)
  imprimerHtml(html, setApercu)
}

export async function telechargerOrganigramme(arbre) {
  const { html } = await htmlOrganigramme(arbre)
  telechargerHtml(nomFichierOrganigramme(), html)
}
