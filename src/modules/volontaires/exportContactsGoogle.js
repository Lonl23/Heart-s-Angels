/** Export Google Contacts (CSV) — label « Personnes de l'ASBL ». */

const LABEL = "Personnes de l'ASBL"

function csvCell(v) {
  const s = String(v ?? '')
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function adresseDe(fiche) {
  const d = fiche?.adresse_detail
  if (d && typeof d === 'object') {
    const ville = [d.cp, d.localite].filter(Boolean).join(' ')
    return [d.rue, ville, d.pays].filter(Boolean).join(', ')
  }
  return String(fiche?.adresse || '').trim()
}

function ligneContact(u) {
  const prenom = String(u.prenom || '').trim()
  const nom = String(u.nom || '').trim()
  const email = String(u.email || u.fiche?.email_perso || '').trim()
  const tel = String(u.fiche?.telephone || u.telephone || '').trim()
  const adresse = adresseDe(u.fiche)
  return {
    Name: `${prenom} ${nom}`.trim(),
    'Given Name': prenom,
    'Family Name': nom,
    'E-mail 1 - Type': 'Work',
    'E-mail 1 - Value': email,
    'Phone 1 - Type': 'Mobile',
    'Phone 1 - Value': tel,
    'Address 1 - Type': 'Home',
    'Address 1 - Formatted': adresse,
    'Organization 1 - Name': "Heart's Angels ASBL",
    'Group Membership': `* ${LABEL}`,
  }
}

const COLONNES = [
  'Name', 'Given Name', 'Family Name',
  'E-mail 1 - Type', 'E-mail 1 - Value',
  'Phone 1 - Type', 'Phone 1 - Value',
  'Address 1 - Type', 'Address 1 - Formatted',
  'Organization 1 - Name',
  'Group Membership',
]

export function contactsPersonnelPourGoogle(membres) {
  return (membres || [])
    .filter(u => u && u.actif !== false && u.role !== 'partenaire')
    .map(ligneContact)
    .filter(l => l.Name || l['E-mail 1 - Value'] || l['Phone 1 - Value'])
    .sort((a, b) => a.Name.localeCompare(b.Name, 'fr'))
}

export function csvGoogleContacts(lignes) {
  const head = COLONNES.join(',')
  const rows = lignes.map(l => COLONNES.map(c => csvCell(l[c])).join(','))
  // BOM pour Excel / import Google Contacts
  return `\uFEFF${[head, ...rows].join('\n')}`
}

export function telechargerContactsGoogle(membres) {
  const lignes = contactsPersonnelPourGoogle(membres)
  if (!lignes.length) return { ok: false, error: 'Aucun contact personnel à exporter.' }
  const blob = new Blob([csvGoogleContacts(lignes)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const d = new Date()
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  a.href = url
  a.download = `personnes-asbl-google-contacts-${stamp}.csv`
  a.click()
  URL.revokeObjectURL(url)
  return { ok: true, count: lignes.length, label: LABEL }
}
