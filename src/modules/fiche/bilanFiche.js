import { QUALIFS, SPECIALISATIONS_INF, lblRoleMission } from './ficheSchema'
import { libelleTypeActivite } from '@/modules/secours/activitesSecours'
import { STATUTS as STATUTS_SOUHAIT } from '@/modules/souhaits/statuts'
import { COMPETENCES_DEFAUT, getChampFiche } from '@/lib/competencesReferentiel'

const CAT_QUAL = {
  ambulancier: 'Secourisme',
  secouriste: 'Secourisme',
  chauffeur: 'Permis',
  infirmier: 'Soins',
  medecin: 'Soins',
  kine: 'Soins',
  psychologue: 'Soins',
}

export function pad(n) { return String(n).padStart(2, '0') }

export function asDate(v) {
  if (!v) return null
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  // Postgres / JSON : "2026-11-15 11:00:00+00" → ISO
  const normalise = s.includes('T') ? s : s.replace(' ', 'T').replace(/\+00$/, '+00:00')
  const d = new Date(normalise)
  if (!Number.isNaN(d.getTime())) return d
  const d2 = new Date(s)
  return Number.isNaN(d2.getTime()) ? null : d2
}

export function fmtDate(v) {
  const d = asDate(v)
  if (!d) return ''
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`
}

export function fmtQuand(v) {
  const d = asDate(v)
  if (!d) return ''
  const jour = fmtDate(v)
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return jour
  return `${jour} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Heures entre début et fin. Null si la fin manque. */
export function heuresEntre(debut, fin) {
  const a = asDate(debut)
  const b = asDate(fin)
  if (!a || !b) return null
  const ms = b.getTime() - a.getTime()
  if (!(ms > 0)) return null
  return Math.round((ms / 3600000) * 100) / 100
}

export function fmtHeures(h) {
  if (h == null || Number.isNaN(h)) return '—'
  return String(h).replace('.', ',')
}

function etatExpiration(iso, maintenant = new Date()) {
  const d = asDate(iso)
  if (!d) return 'ok'
  const jour = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate())
  if (d < jour) return 'expiree'
  const limite = new Date(jour)
  limite.setDate(limite.getDate() + 60)
  if (d <= limite) return 'bientot'
  return 'ok'
}

export function libelleStatutCompetence(statut) {
  if (statut === 'expiree') return 'Expirée'
  if (statut === 'bientot') return 'Bientôt expirée'
  if (statut === 'secondaire') return 'Secondaire'
  return 'Principale'
}

function ligneDepuisDef(f, def, quals) {
  if (!def || def.actif === false) return null
  const categorie = (def.categorie || 'Autre').trim() || 'Autre'
  const libelle = (def.libelle || def.cle || '').trim() || def.cle
  let present = false

  if (def.detection === 'qualification') {
    present = quals.includes(def.valeur)
  } else if (def.detection === 'champ_rempli') {
    present = !!getChampFiche(f, def.champ_numero)
  } else if (def.detection === 'permis') {
    present = !!f?.permis?.[def.valeur]
  } else if (def.detection === 'selection') {
    present = !!f?.permis?.selection_medicale
  } else {
    return null
  }
  if (!present) return null

  let description = libelle
  const numero = def.besoin_numero ? getChampFiche(f, def.champ_numero) : ''
  if (numero) {
    const prefix = (def.label_numero || '').trim()
    description = prefix ? `${libelle} · ${prefix} ${numero}` : `${libelle} · ${numero}`
  }

  const exp = getChampFiche(f, def.champ_validite)
  let expiration = 'Permanente'
  let statut = 'principale'
  if (exp) {
    expiration = fmtDate(exp)
    const etat = etatExpiration(exp)
    statut = etat === 'ok' ? 'principale' : etat
  } else if (def.besoin_numero || def.champ_validite) {
    expiration = 'Sans date'
  }

  return {
    categorie,
    type: libelle,
    description,
    expiration,
    statut,
    cle: def.cle,
  }
}

/** Lignes du tableau de compétences, à partir de la fiche (+ référentiel IT optionnel). */
export function lignesCompetence(f, referentiel) {
  const quals = Array.isArray(f?.qualifications) ? f.qualifications : []
  const defs = (Array.isArray(referentiel) && referentiel.length ? referentiel : COMPETENCES_DEFAUT)
    .filter(r => r && r.actif !== false)
    .slice()
    .sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0) || String(a.libelle || '').localeCompare(String(b.libelle || ''), 'fr'))

  const rows = []
  const handledQuals = new Set()

  for (const def of defs) {
    const ligne = ligneDepuisDef(f, def, quals)
    if (!ligne) continue
    rows.push(ligne)
    if (def.detection === 'qualification' && def.valeur) handledQuals.add(def.valeur)
  }

  // Qualifications présentes sur la fiche mais absentes du référentiel.
  for (const q of quals) {
    if (handledQuals.has(q)) continue
    const def = QUALIFS.find(x => x.v === q)
    rows.push({
      categorie: CAT_QUAL[q] || 'Autre',
      type: def?.l || q,
      description: def?.l || q,
      expiration: 'Permanente',
      statut: 'principale',
    })
  }

  for (const s of f?.infirmier?.specialisations || []) {
    const def = SPECIALISATIONS_INF.find(x => x.v === s)
    rows.push({
      categorie: 'Soins',
      type: 'Spécialisation',
      description: def?.l || s,
      expiration: 'Permanente',
      statut: 'secondaire',
    })
  }

  return rows
}

export function compterCompetences(lignes) {
  return {
    detenues: lignes.length,
    bientot: lignes.filter(l => l.statut === 'bientot').length,
    expirees: lignes.filter(l => l.statut === 'expiree').length,
  }
}

const CHAMPS_PROFIL = [
  ['photo', 'Photo'],
  ['naissance', 'Date de naissance'],
  ['lieu', 'Lieu de naissance'],
  ['adresse', 'Adresse'],
  ['telephone', 'Téléphone'],
  ['email', 'E-mail'],
  ['engagement', 'Date d’engagement'],
  ['prevenir', 'Personne à prévenir'],
]

/** Ce qui manque vraiment pour le bilan. Pas un pourcentage inventé. */
export function manquesProfil(prof, f) {
  const contact = (f?.contacts_urgence || []).some(c =>
    String(c?.telephone || '').trim() && (String(c?.prenom || '').trim() || String(c?.nom || '').trim()),
  )
  const ok = {
    photo: !!f?.photo_url,
    naissance: !!f?.date_naissance,
    lieu: !!String(f?.lieu_naissance || '').trim(),
    adresse: !!String(f?.adresse || '').trim(),
    telephone: !!String(f?.telephone || '').trim(),
    email: !!String(prof?.email || '').trim(),
    engagement: !!f?.date_engagement,
    prevenir: contact,
  }
  return CHAMPS_PROFIL.filter(([k]) => !ok[k]).map(([, l]) => l)
}

/** Hors bilan : annulés / attente externe. Les non réalisés restent visibles. */
const STATUTS_ECARTES = new Set(['annule', 'demande_info_externe'])

export function libelleStatutSouhaitBilan(statut) {
  return STATUTS_SOUHAIT[statut]?.l || statut || '—'
}

function dateEffectiveSouhait(s) {
  if (s?.statut === 'realise' && s.date_realisee) return s.date_realisee
  return s?.date_souhaitee || s?.date_fin || s?.date_realisee || null
}

/** Activités déjà jointes (RPC bilan) ou via inscriptions. */
export function lignesActivites(activites, inscriptions) {
  const liste = Array.isArray(activites) ? activites : []
  // Nouveau format RPC : chaque activité est déjà une ligne pour le volontaire.
  if (!inscriptions || inscriptions.length === 0) {
    return liste.map(a => {
      if (!a?.id) return null
      const estDps = a.type === 'preventif'
      return {
        id: `a-${a.id}`,
        lien: `/app/secours/activites/${a.id}`,
        date: a.debut,
        fin: a.fin,
        famille: estDps ? 'DPS' : libelleTypeActivite(a.type),
        cle: estDps ? 'dps' : (a.type || 'activite'),
        titre: a.titre || 'Activité',
        lieu: a.lieu || '',
        fonction: '',
        heures: heuresEntre(a.debut, a.fin),
        statut: '',
        categorie: estDps ? 'dps' : 'autre',
      }
    }).filter(Boolean)
  }
  const parId = new Map(liste.map(a => [a.id, a]))
  return (inscriptions || []).map(i => {
    const a = parId.get(i.activite_id)
    if (!a) return null
    const estDps = a.type === 'preventif'
    return {
      id: `a-${a.id}`,
      lien: `/app/secours/activites/${a.id}`,
      date: a.debut,
      fin: a.fin,
      famille: estDps ? 'DPS' : libelleTypeActivite(a.type),
      cle: estDps ? 'dps' : (a.type || 'activite'),
      titre: a.titre || 'Activité',
      lieu: a.lieu || '',
      fonction: '',
      heures: heuresEntre(a.debut, a.fin),
      statut: '',
      categorie: estDps ? 'dps' : 'autre',
    }
  }).filter(Boolean)
}

/**
 * Souhaits du bilan.
 * - Format RPC : chaque élément a déjà role_mission (+ champs souhait).
 * - Ancien format : souhaits + lignes personnel séparées.
 */
export function lignesSouhaits(souhaits, personnel) {
  const liste = Array.isArray(souhaits) ? souhaits : []
  // RPC : role_mission présent sur la même ligne que le souhait.
  if (!personnel || personnel.length === 0) {
    return liste.map(s => {
      if (!s || s.fictif) return null
      if (STATUTS_ECARTES.has(s.statut)) return null
      const titre = [s.beneficiaire_prenom, s.description].filter(Boolean).join(' — ') || 'Souhait'
      return {
        id: `s-${s.id}`,
        lien: s.id ? `/app/souhaits/${s.id}` : '',
        date: dateEffectiveSouhait(s),
        fin: s.date_fin,
        famille: 'Souhait',
        cle: 'souhait',
        titre,
        lieu: s.localisation || '',
        fonction: s.role_mission ? lblRoleMission(s.role_mission) : '',
        heures: null,
        statut: s.statut || '',
        categorie: 'souhait',
      }
    }).filter(Boolean)
  }
  const parId = new Map(liste.map(s => [s.id, s]))
  return (personnel || []).map(p => {
    const s = parId.get(p.souhait_id)
    if (!s || s.fictif) return null
    if (STATUTS_ECARTES.has(s.statut)) return null
    const titre = [s.beneficiaire_prenom, s.description].filter(Boolean).join(' — ') || 'Souhait'
    return {
      id: `s-${s.id}`,
      lien: s.id ? `/app/souhaits/${s.id}` : '',
      date: dateEffectiveSouhait(s),
      fin: s.date_fin,
      famille: 'Souhait',
      cle: 'souhait',
      titre,
      lieu: s.localisation || '',
      fonction: p.role_mission ? lblRoleMission(p.role_mission) : '',
      heures: null,
      statut: s.statut || '',
      categorie: 'souhait',
    }
  }).filter(Boolean)
}

export function fusionParticipations(activites, souhaits) {
  return [...activites, ...souhaits].sort((a, b) => {
    const da = asDate(a.date)?.getTime() || 0
    const db = asDate(b.date)?.getTime() || 0
    return db - da
  })
}

/** Fin du jour de consultation : tout ce qui est après est exclu du bilan. */
export function finJourConsultation(maintenant = new Date()) {
  return new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate(), 23, 59, 59, 999)
}

/** Participations déjà passées (pas le futur). */
export function participationsDuLivret(lignes, maintenant = new Date()) {
  const finJour = finJourConsultation(maintenant)
  return (lignes || []).filter(l => {
    const d = asDate(l.date)
    return d && d.getTime() <= finJour.getTime()
  })
}

export function estPasse(ligne, maintenant = new Date()) {
  const d = asDate(ligne?.date)
  if (!d) return false
  return d.getTime() <= finJourConsultation(maintenant).getTime()
}

export function dansPeriode(ligne, periode, maintenant = new Date()) {
  if (!estPasse(ligne, maintenant)) return false
  const d = asDate(ligne.date)
  if (!d) return false
  if (periode === 'toutes' || periode === 'passe') return true
  if (periode === 'mois') return d.getFullYear() === maintenant.getFullYear() && d.getMonth() === maintenant.getMonth()
  if (periode === 'annee') return d.getFullYear() === maintenant.getFullYear()
  const an = Number(periode)
  if (Number.isFinite(an) && an > 1900) return d.getFullYear() === an
  return true
}

/** Compteurs du bilan : uniquement le passé, souhaits et DPS séparés. */
export function compterBilanActivite(lignes, maintenant = new Date()) {
  const passe = participationsDuLivret(lignes, maintenant)
  const souhaits = passe.filter(l => l.categorie === 'souhait' || l.cle === 'souhait')
  const dps = passe.filter(l => l.categorie === 'dps' || l.cle === 'dps')
  return {
    souhaitsInscrits: souhaits.length,
    souhaitsRealises: souhaits.filter(l => l.statut === 'realise').length,
    souhaitsNonRealises: souhaits.filter(l => l.statut === 'non_realise').length,
    dps: dps.length,
  }
}

/** @deprecated Utiliser compterBilanActivite. */
export function compterParticipations(lignes, maintenant = new Date()) {
  const c = compterBilanActivite(lignes, maintenant)
  return {
    total: c.souhaitsInscrits + c.dps,
    aVenir: 0,
    mois: participationsDuLivret(lignes, maintenant).filter(l => dansPeriode(l, 'mois', maintenant)).length,
    annee: participationsDuLivret(lignes, maintenant).filter(l => dansPeriode(l, 'annee', maintenant)).length,
    ...c,
  }
}

export function anneesBilan(lignes = [], maintenant = new Date()) {
  const y = maintenant.getFullYear()
  const fromData = new Set(
    participationsDuLivret(lignes, maintenant)
      .map(l => asDate(l.date)?.getFullYear())
      .filter(n => Number.isFinite(n)),
  )
  for (let i = 0; i < 5; i += 1) fromData.add(y - i)
  return [...fromData].sort((a, b) => b - a)
}

const FAMILLES = [
  ['dps', 'DPS'],
  ['souhait', 'Souhaits'],
  ['activite', 'Activité'],
  ['garde', 'Garde'],
  ['manoeuvre', 'Manœuvre'],
  ['formation', 'Formation'],
]

/** Nombre de participations par famille et par année. Les zéros sont de vrais zéros. */
export function grilleAnnees(lignes, maintenant = new Date()) {
  const passe = participationsDuLivret(lignes, maintenant)
  const annees = anneesBilan(passe, maintenant).slice(0, 5).sort((a, b) => a - b)
  const lignesGrille = FAMILLES.map(([cle, label]) => ({
    label,
    cellules: annees.map(an => passe.filter(l => l.cle === cle && asDate(l.date)?.getFullYear() === an).length),
  }))
  const heures = annees.map(an => {
    const somme = passe
      .filter(l => asDate(l.date)?.getFullYear() === an && l.heures != null)
      .reduce((s, l) => s + l.heures, 0)
    return Math.round(somme * 100) / 100
  })
  return { annees, lignes: lignesGrille, heures }
}

export function separerBilan(lignes, maintenant = new Date()) {
  const passe = participationsDuLivret(lignes, maintenant)
  return {
    souhaits: passe.filter(l => l.categorie === 'souhait' || l.cle === 'souhait'),
    dps: passe.filter(l => l.categorie === 'dps' || l.cle === 'dps'),
  }
}

export function totalHeures(lignes) {
  const somme = lignes.reduce((s, l) => s + (l.heures || 0), 0)
  return Math.round(somme * 100) / 100
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
}

function lignesTableau(lignes, vide) {
  if (!lignes.length) return `<tr><td colspan="5">${esc(vide)}</td></tr>`
  return lignes.map(o => (
    `<tr><td>${esc(fmtDate(o.date) || '—')}</td><td>${esc(o.famille)}</td><td>${esc(o.titre)}${o.lieu ? ' · ' + esc(o.lieu) : ''}</td><td class="num">${esc(fmtHeures(o.heures))}</td><td>${esc(o.fonction || '—')}</td></tr>`
  )).join('')
}

/** Nom du fichier que le volontaire récupère. */
export function nomFichierLivret(nom, prenom) {
  const base = `bilan-activite-${nom || ''}-${prenom || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${base || 'bilan-activite'}.html`
}

export function htmlLivret({
  organisation,
  adresse,
  logo,
  imprimePar,
  civilite,
  nom,
  prenom,
  photo,
  dateNaissance,
  lieuNaissance,
  adressePerso,
  telephone,
  email,
  dateEngagement,
  competences = [],
  operations = [],
}) {
  const retenues = participationsDuLivret(operations)
  const { souhaits, dps } = separerBilan(retenues)
  const comptes = compterBilanActivite(retenues)
  const grille = grilleAnnees(retenues)
  const heuresDps = totalHeures(dps)
  const titre = `${civilite ? civilite + ' ' : ''}${(nom || '').toUpperCase()} ${prenom || ''}`.trim()
  const quand = new Date()
  const jour = fmtDate(`${quand.getFullYear()}-${pad(quand.getMonth() + 1)}-${pad(quand.getDate())}`)
  const imprime = `imprimé par ${imprimePar || 'Heart’s Angels'} le ${jour} à ${pad(quand.getHours())}:${pad(quand.getMinutes())}`
  const compRows = competences.length
    ? competences.map(c => `<tr><td>${esc(c.categorie)}</td><td>${esc(c.type)}</td><td>${esc(c.description)}</td><td>${esc(c.expiration)}</td></tr>`).join('')
    : '<tr><td colspan="4">Aucune compétence enregistrée.</td></tr>'
  const headAns = grille.annees.map(a => `<th class="num">${a}</th>`).join('')
  const bodyAns = grille.lignes.map(l => `<tr><td>${esc(l.label)}</td>${l.cellules.map(n => `<td class="num">${n}</td>`).join('')}</tr>`).join('')
  const heuresAns = grille.heures.map(h => `<td class="num">${esc(fmtHeures(h))} h</td>`).join('')
  const lignesSouhaitsHtml = souhaits.length
    ? souhaits.map(o => (
      `<tr><td>${esc(fmtDate(o.date) || '—')}</td><td>${esc(libelleStatutSouhaitBilan(o.statut))}</td><td>${esc(o.titre)}${o.lieu ? ' · ' + esc(o.lieu) : ''}</td><td>${esc(o.fonction || '—')}</td></tr>`
    )).join('')
    : '<tr><td colspan="4">Aucun souhait passé.</td></tr>'
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>Bilan d’activité — ${esc(titre)}</title>
<style>
  body { margin: 24px; color: #1A1514; font: 13px/1.4 "Segoe UI", system-ui, sans-serif; }
  header { display: flex; justify-content: space-between; gap: 16px; align-items: center; border-bottom: 3px solid #0E4A5A; padding-bottom: 10px; }
  header img { width: 64px; height: 64px; object-fit: contain; }
  header h1 { margin: 0; font-size: 16px; color: #0E4A5A; text-align: right; }
  header p { margin: 2px 0 0; text-align: right; color: #5c564f; }
  h2 { margin: 22px 0 8px; color: #0E4A5A; font-size: 22px; border-bottom: 3px solid #0E4A5A; display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  h2 span { font-size: 11px; font-weight: 500; color: #5c564f; text-align: right; }
  h3 { margin: 18px 0 8px; color: #0E4A5A; font-size: 15px; border-left: 4px solid #1BB0CE; padding-left: 8px; }
  .identite { display: flex; gap: 14px; background: #f4f7fb; border-radius: 8px; padding: 12px; }
  .identite img, .identite .ph { width: 92px; height: 110px; object-fit: cover; border-radius: 4px; background: #1BB0CE; color: #fff; display: grid; place-items: center; font-weight: 700; }
  .identite h3 { margin: 0 0 8px; border: none; padding: 0; font-size: 18px; }
  dl { display: grid; grid-template-columns: 140px 1fr 140px 1fr; gap: 3px 10px; margin: 0; }
  dt { color: #7A7470; }
  dd { margin: 0; font-weight: 650; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { background: #0E4A5A; color: #fff; text-align: left; padding: 6px 8px; }
  td { padding: 5px 8px; border-bottom: 1px solid #e3eaf3; }
  tbody tr:nth-child(even) td { background: #f7fafc; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .total { text-align: right; margin: 6px 0 0; font-size: 12px; }
  .note { margin: 6px 0 0; color: #5c564f; font-size: 11.5px; }
  tr.somme td { font-weight: 700; background: #eef3f8; }
  footer { margin-top: 28px; border-top: 1px solid #d5dee8; padding-top: 8px; display: flex; justify-content: space-between; color: #7A7470; font-size: 11px; }
  @media print { body { margin: 12mm; } thead { display: table-header-group; } }
</style></head><body>
<header>
  ${logo ? `<img src="${esc(logo)}" alt="">` : '<div></div>'}
  <div><h1>${esc(organisation)}</h1><p>${esc(adresse)}</p></div>
</header>
<h2>Bilan d’activité <span>${esc(imprime)}</span></h2>
<section class="identite">
  ${photo ? `<img src="${esc(photo)}" alt="">` : `<div class="ph">${esc(((prenom || ' ')[0] + (nom || ' ')[0]).toUpperCase())}</div>`}
  <div style="flex:1">
    <h3>${esc(titre)}</h3>
    <dl>
      <dt>Date de naissance</dt><dd>${esc(fmtDate(dateNaissance) || '—')}</dd>
      <dt>Lieu de naissance</dt><dd>${esc(lieuNaissance || '—')}</dd>
      <dt>Adresse</dt><dd>${esc(adressePerso || '—')}</dd>
      <dt>Date d’engagement</dt><dd>${esc(fmtDate(dateEngagement) || '—')}</dd>
      <dt>Téléphone</dt><dd>${esc(telephone || '—')}</dd>
      <dt>E-mail</dt><dd>${esc(email || '—')}</dd>
      <dt>Organisation</dt><dd>${esc(organisation)}</dd>
      <dt></dt><dd></dd>
    </dl>
  </div>
</section>
<h3>Compétences valides au ${esc(jour)}</h3>
<table><thead><tr><th>Catégorie</th><th>Type</th><th>Description</th><th>Expiration</th></tr></thead><tbody>${compRows}</tbody></table>
<h3>Synthèse (passé uniquement)</h3>
<table><thead><tr><th>Indicateur</th><th class="num">Nombre</th></tr></thead><tbody>
<tr><td>Souhaits inscrits</td><td class="num">${comptes.souhaitsInscrits}</td></tr>
<tr><td>Souhaits réalisés</td><td class="num">${comptes.souhaitsRealises}</td></tr>
<tr><td>Souhaits non réalisés</td><td class="num">${comptes.souhaitsNonRealises}</td></tr>
<tr><td>DPS</td><td class="num">${comptes.dps}</td></tr>
</tbody></table>
<h3>Souhaits</h3>
<table><thead><tr><th>Date</th><th>Statut</th><th>Description</th><th>Fonction</th></tr></thead><tbody>${lignesSouhaitsHtml}</tbody></table>
<h3>DPS</h3>
<table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Heures</th><th>Fonction</th></tr></thead><tbody>${lignesTableau(dps, 'Aucun DPS passé.')}</tbody></table>
<p class="total">Total des heures — DPS : ${esc(fmtHeures(heuresDps))} h</p>
<h3>Bilan des participations sur 5 ans</h3>
<table><thead><tr><th>Activité</th>${headAns}</tr></thead><tbody>
${bodyAns}
<tr class="somme"><td>TOTAL HEURES</td>${heuresAns}</tr>
</tbody></table>
<p class="note">Document généré automatiquement. Uniquement les participations antérieures à la date de consultation. Les activités à venir n’y figurent pas.</p>
<footer><span>${esc(organisation)}${adresse ? ' · ' + esc(adresse) : ''}</span><span>Bilan d’activité</span></footer>
</body></html>`
}

function blobLivret(donnees) {
  return new Blob([htmlLivret(donnees)], { type: 'text/html;charset=utf-8' })
}

/** Télécharge le récapitulatif. Le volontaire l’ouvre puis l’enregistre en PDF s’il le souhaite. */
export function telechargerLivret(donnees) {
  if (typeof document === 'undefined') return false
  const url = URL.createObjectURL(blobLivret(donnees))
  const a = document.createElement('a')
  a.href = url
  a.download = nomFichierLivret(donnees.nom, donnees.prenom)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
  return true
}

export function ouvrirLivret(donnees) {
  if (typeof window === 'undefined') return false
  const url = URL.createObjectURL(blobLivret(donnees))
  const w = window.open(url, '_blank')
  if (!w) {
    URL.revokeObjectURL(url)
    return false
  }
  const tenter = () => {
    try { w.focus(); w.print() } catch { /* la fenêtre reste ouverte, le fichier est lisible */ }
  }
  w.addEventListener('load', tenter)
  setTimeout(tenter, 400)
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return true
}

export function civiliteLibelle(v) {
  if (v === 'monsieur') return 'Monsieur'
  if (v === 'madame') return 'Madame'
  return ''
}
