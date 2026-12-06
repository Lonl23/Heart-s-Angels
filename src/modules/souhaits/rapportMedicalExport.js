import { escHtml } from './documentA4.js'
import { stupefiantsMission, bilanLigne } from './stupefiantsSchema.js'
import { debitLabel } from './medCalc.js'

const VOIES_DETRESSE = {
  iv: 'IV', im: 'IM', sc: 'SC', nebulisation: 'Nébulisation', autre: 'Autre',
}
function lblVoieDetresse(v) {
  return VOIES_DETRESSE[v] || v || ''
}

function protocoleDetresse(mission) {
  const raw = mission?.protocole_detresse
  if (Array.isArray(raw)) return { lignes: raw, notes: '', document: null }
  if (raw && typeof raw === 'object') {
    return {
      lignes: Array.isArray(raw.lignes) ? raw.lignes : [],
      notes: raw.notes || '',
      document: raw.document || null,
    }
  }
  return { lignes: [], notes: '', document: null }
}

/** Ancien libellé (bannières / compat). Préférer sujetRapportMedical(souhait). */
export const SUJET_RAPPORT_MEDICAL = '!!! SECRET MEDICAL !!! – INTERVENTION HEART’S ANGELS'

const GENRES = [
  { v: 'donnee', l: 'Données' },
  { v: 'action', l: 'Actions' },
  { v: 'resultat', l: 'Résultats' },
  { v: 'note', l: 'Note pour l’équipage' },
]

function dt(v) {
  if (!v) return ''
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleString('fr-BE', { dateStyle: 'short', timeStyle: 'short' })
}

function dateBe(v) {
  if (!v) return ''
  const d = new Date(String(v).slice(0, 10) + 'T12:00:00')
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleDateString('fr-BE')
}

function fmtAdr(a) {
  if (!a || typeof a !== 'object') return typeof a === 'string' ? a.trim() : ''
  const l1 = [a.rue, a.numero].filter(Boolean).join(' ')
  const l2 = [a.cp, a.localite].filter(Boolean).join(' ')
  return [l1, l2, a.pays].filter(Boolean).join(', ')
}

function commeTexte(v) {
  if (v == null || v === false) return ''
  if (v === true) return 'Oui'
  if (Array.isArray(v)) return v.map(x => String(x || '').trim()).filter(Boolean).join(', ')
  return String(v).trim()
}

export function nomBeneficiaire(souhait) {
  return [souhait?.beneficiaire_prenom, souhait?.beneficiaire_nom].filter(Boolean).join(' ').trim() || 'Bénéficiaire'
}

/** Objet du mail : « Prénom Nom : Rapport médical du souhait en date du … » */
export function sujetRapportMedical(souhait) {
  const nom = nomBeneficiaire(souhait)
  const date = dateBe(souhait?.date_souhaitee) || dateBe(souhait?.date_fin) || 'date non précisée'
  return `${nom} : Rapport médical du souhait en date du ${date}`
}

function liste(titre, items) {
  const rows = (items || []).map(x => String(x || '').trim()).filter(Boolean)
  if (!rows.length) return ''
  return `<h2>${escHtml(titre)}</h2><ul>${rows.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>`
}

function dlPairs(titre, pairs) {
  const rows = (pairs || []).filter(([, v]) => commeTexte(v))
  if (!rows.length) return ''
  return `<h2>${escHtml(titre)}</h2><table><tbody>${rows.map(([k, v]) =>
    `<tr><th style="width:34%">${escHtml(k)}</th><td>${escHtml(commeTexte(v))}</td></tr>`).join('')}</tbody></table>`
}

function tableauCible(c) {
  const lignes = [
    ['D', c.donnee],
    ['A', c.action],
    ['R', c.resultat],
  ].map(([k, t]) => `<tr><th>${k}</th><td>${escHtml(t || '')}</td></tr>`).join('')
  const besoin = c.besoin_n
    ? `<div style="font-size:11px;color:#5a6a6e;margin:0 0 4px">${escHtml(`${c.besoin_n}. ${c.besoin_libelle || 'Besoin Henderson'}`)}</div>`
    : ''
  const meta = []
  if (c.created_at) meta.push(`créé ${escHtml(String(c.created_at).slice(0, 16).replace('T', ' '))}`)
  if (c.profiles?.prenom || c.auteur_prenom) {
    meta.push(escHtml([c.profiles?.prenom || c.auteur_prenom, c.profiles?.nom || c.auteur_nom].filter(Boolean).join(' ')))
  }
  const pied = meta.length ? `<div style="font-size:10px;color:#7a8588;margin:2px 0 6px">${meta.join(' · ')}</div>` : ''
  return `${besoin}<h3>${escHtml(c.probleme || 'Problème')}</h3>${pied}<table><tbody>${lignes}</tbody></table>`
}

/** Normalise prises → liste { heure, prevue?, stock? }. */
export function administrationsDepuisMed(md) {
  const p = md?.prises
  const out = []
  if (Array.isArray(p)) {
    for (const x of p) {
      if (x?.donne && (x.heure || x.reelle || x.prevue)) {
        out.push({
          heure: x.heure || x.reelle || x.prevue,
          prevue: x.prevue || '',
          stock: x.stock || '',
        })
      }
    }
    return out
  }
  if (!p || typeof p !== 'object') return out
  if (Array.isArray(p.events)) {
    for (const h of p.events) {
      if (!h) continue
      if (typeof h === 'string') out.push({ heure: h, prevue: '', stock: '' })
      else out.push({ heure: String(h.heure || h.reelle || ''), prevue: '', stock: h.stock || '' })
    }
  }
  for (const [k, v] of Object.entries(p)) {
    if (k === 'events') continue
    if (v && typeof v === 'object' && v.donne) {
      out.push({ heure: v.reelle || k, prevue: k, stock: v.stock || '' })
    }
  }
  return out.sort((a, b) => String(a.heure).localeCompare(String(b.heure)))
}

function libelleTraitementPrevu(md) {
  const parts = [md.medicament, md.dosage, md.voie].filter(Boolean)
  if (md.type_admin === 'si_necessaire') {
    parts.push('si nécessaire')
    if (md.posologie_max) parts.push(`max/jour ${md.posologie_max}`)
  } else if (Array.isArray(md.horaires) && md.horaires.length) {
    parts.push(`heures ${md.horaires.join(', ')}`)
  } else if (md.frequence) {
    parts.push(md.frequence)
  }
  const debit = debitLabel(md)
  if (debit) parts.push(debit)
  const p = md.perfusion || {}
  if (p.type_liquide || p.volume_ml || p.quantite_med) {
    parts.push(['perfusion', p.type_liquide, p.quantite_med, p.volume_ml != null && p.volume_ml !== '' ? `${p.volume_ml} ml` : '']
      .filter(Boolean).join(' '))
  }
  if (md.notes) parts.push(md.notes)
  return parts.filter(Boolean).join(' · ')
}

function lignesInjections(injections) {
  const out = []
  for (const inj of injections || []) {
    const quand = dt(inj.injecte_le || inj.at || inj.heure)
    const flags = [
      inj.medecin_coordinateur_prevenu && 'médecin coordinateur prévenu',
      inj.coordinateur_medical_prevenu && 'coordinateur médical prévenu',
    ].filter(Boolean)
    const lignes = Array.isArray(inj.lignes) && inj.lignes.length
      ? inj.lignes
      : [{ medicament: inj.medicament || inj.produit, dosage: inj.dose || inj.dosage, voie: inj.voie }]
    for (const l of lignes) {
      out.push([
        quand,
        l.medicament || l.produit,
        l.dosage || l.dose,
        l.voie && (lblVoieDetresse(l.voie) || l.voie),
        inj.par_nom,
        flags.join(', '),
      ].filter(Boolean).join(' · '))
    }
  }
  return out
}

function adressePec(m) {
  if (!m) return ''
  return fmtAdr(m.pec_type === 'Domicile du patient' ? m.patient_adresse : m.pec_adresse)
}

function resumeSouhaitHtml(souhait) {
  const s = souhait || {}
  const m = s.mission || {}
  const pecAdr = adressePec(m)
  const destAdr = fmtAdr(m.dest_adresse)
  const baseAdr = fmtAdr(m.base_adresse)
  const pecBits = [
    m.pec_type,
    m.pec_institution,
    pecAdr,
    m.pec_service && `service ${m.pec_service}`,
    m.pec_etage && `ét. ${m.pec_etage}`,
    m.pec_aile && `aile ${m.pec_aile}`,
    m.pec_chambre && `ch. ${m.pec_chambre}`,
    m.arrivee_pec && `arrivée ${dt(m.arrivee_pec)}`,
    m.depart_pec && `départ ${dt(m.depart_pec)}`,
  ].filter(Boolean)
  const destBits = [
    m.dest_nom,
    destAdr,
    m.dest_precisions,
    m.arrivee_destination && `sur place ${dt(m.arrivee_destination)}`,
  ].filter(Boolean)
  const acts = (Array.isArray(m.activites_sur_place) ? m.activites_sur_place : [])
    .map(a => [a.nom, a.heure && String(a.heure).slice(0, 5), a.telephone, fmtAdr(a.adresse), a.notes].filter(Boolean).join(' · '))
    .filter(Boolean)
  const lignes = [
    s.date_souhaitee && `Date du souhait : ${dateBe(s.date_souhaitee)}${s.date_fin && s.date_fin !== s.date_souhaitee ? ` → ${dateBe(s.date_fin)}` : ''}`,
    s.description && `Description : ${s.description}`,
    s.localisation && `Localisation / activités (demande) : ${s.localisation}`,
    (m.base_nom || baseAdr) && `Base : ${[m.base_nom, baseAdr].filter(Boolean).join(' — ')}`,
    pecBits.length && `Prise en charge : ${pecBits.join(' · ')}`,
    m.pec_precisions && `Précisions PEC : ${m.pec_precisions}`,
    destBits.length && `Destination : ${destBits.join(' — ')}`,
    acts.length && `Activités / autres destinations : ${acts.join(' ; ')}`,
    m.retour_type && `Retour : ${[m.retour_type, m.retour_heure && dt(m.retour_heure), m.retour_precisions].filter(Boolean).join(' · ')}`,
    s.besoins_specifiques && `Besoins spécifiques : ${s.besoins_specifiques}`,
  ].filter(Boolean)
  if (!lignes.length) return ''
  return `<h2>Résumé du souhait</h2><ul>${lignes.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>`
}

function infosCliniquesHtml(souhait) {
  const s = souhait || {}
  const m = s.mission || {}
  const pathos = [
    ...(Array.isArray(m.pathologies_noms) ? m.pathologies_noms : []),
    ...(m.pathologies && !Array.isArray(m.pathologies_noms) ? [m.pathologies] : []),
  ].map(x => String(x || '').trim()).filter(Boolean)
  const cats = m.categories || {}
  const blocs = [
    liste('Pathologies (catégories souhait)', cats.pathologies),
    liste('Pathologies', pathos),
    liste('Activités (demande)', cats.activites),
    s.notes_medicales ? `<h2>Notes médicales</h2><p>${escHtml(s.notes_medicales)}</p>` : '',
    dlPairs('Contexte clinique', [
      ['Allergies', m.allergies],
      ['Ne pas réanimer', m.ne_pas_reanimer ? 'OUI' : ''],
      ['Détails acharnement', m.details_acharnement],
      ['Antécédents', m.antecedents_liste || m.antecedents],
      ['Douleurs', m.douleurs],
      ['Cible SpO₂', m.cible_saturation_o2],
      ['Débit O₂', m.debit_o2 && `${m.debit_o2} L/min`],
      ['Interface / apport O₂', m.interface_o2 || m.apport_o2],
      ['Cible TA', m.cible_ta],
      ['Cible FC', m.cible_fc],
      ['Continence fécale', m.continence_fecale],
      ['Continence urinaire', m.continence_urinaire],
      ['Précisions continences', m.precisions_continences],
      ['Alimentation', m.alimentation],
      ['Déglutition', m.deglutition],
      ['Mobilisations', m.mobilisations],
      ['Communication', m.communication],
      ['Voie d’accès', m.voie_acces],
    ]),
  ]
  return blocs.filter(Boolean).join('')
}

function consentementsHtml(m) {
  const ren = m?.rencontre && typeof m.rencontre === 'object' ? m.rencontre : {}
  const cons = ren.consentement || {}
  const photos = ren.photos || {}
  const pairs = [
    ['Consentement libre et éclairé',
      cons.signature || m.consentement
        ? `Oui${cons.signe_le ? ` (${dt(cons.signe_le)})` : ''}${cons.document_signe?.path ? ' — scan joint au dossier' : ''}`
        : (m.consentement === false ? 'Non' : '')],
    ['Autorisation droit à l’image',
      photos.signature || m.autorisation_photos
        ? `${commeTexte(photos.niveau || m.autorisation_photos)}${photos.signe_le ? ` (${dt(photos.signe_le)})` : ''}${photos.document_signe?.path ? ' — scan joint au dossier' : ''}`
        : ''],
  ]
  return dlPairs('Consentements', pairs)
}

function protocoleHtml(m, injections) {
  const proto = protocoleDetresse(m)
  const prevues = (proto.lignes || [])
    .filter(r => (r.medicament || '').trim() || (r.dosage || '').trim())
    .map(r => [r.medicament, r.dosage && `Dosage ${r.dosage}`, r.voie && `voie ${lblVoieDetresse(r.voie) || r.voie}`].filter(Boolean).join(' · '))
  const detresse = lignesInjections(injections)
  if (!prevues.length && !proto.notes && !detresse.length) return ''
  return `<h2>Protocole de détresse</h2>
    ${prevues.length ? `<p><strong>Prévu</strong></p><ul>${prevues.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>` : ''}
    ${proto.notes ? `<p>${escHtml(proto.notes)}</p>` : ''}
    ${detresse.length ? `<p><strong>Injections du jour</strong></p><ul>${detresse.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>` : ''}`
}

function stupsHtmlFromMission(m) {
  const stups = stupefiantsMission(m)
  if (!stups.lignes.length) return ''
  const rows = stups.lignes.map(l => {
    const b = bilanLigne(l)
    const usages = (l.usages || []).map(u => [u.heure, u.dose, u.notes].filter(Boolean).join(' · ')).filter(Boolean)
    return `<tr>
      <td>${escHtml([l.produit, l.dosage].filter(Boolean).join(' · '))}</td>
      <td>${escHtml(String(b.remise))}</td>
      <td>${escHtml(usages.length ? usages.join(' ; ') : String(b.utilisee))}</td>
      <td>${escHtml(String(b.retour))}</td>
      <td>${escHtml([l.lot && `lot ${l.lot}`, l.dlc && `DLC ${l.dlc}`, l.justification].filter(Boolean).join(' · '))}</td>
    </tr>`
  }).join('')
  const sig = (bloc, label) => {
    if (!bloc?.signature_remettant && !bloc?.signature_receveur) return ''
    const img = (dataUrl, nom) => {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) return ''
      return `<div style="display:inline-block;margin:6px 16px 0 0;vertical-align:top">
        <div style="font-size:12px;color:#555">${escHtml(nom)}</div>
        <img src="${dataUrl}" alt="signature" style="max-height:64px;max-width:180px;border:1px solid #ddd;background:#fff" />
      </div>`
    }
    return `<div style="margin:10px 0 14px">
      <p style="margin:0 0 4px"><strong>${escHtml(label)}</strong> — ${escHtml(String(bloc.date || '').slice(0, 10))}${bloc.heure ? ` à ${escHtml(String(bloc.heure))}` : ''}
      · remettant ${escHtml(bloc.remettant_nom || '')}
      · receveur ${escHtml(bloc.receveur_nom || '')}</p>
      ${img(bloc.signature_remettant, 'Signature remettant')}
      ${img(bloc.signature_receveur, 'Signature receveur')}
    </div>`
  }
  return `<h2>Registre stupéfiants</h2>
    <p style="font-size:13px;color:#555">Feuille officielle « Départs &amp; retours stupéfiants » jointe en PDF.</p>
    <table><thead><tr><th>Produit</th><th>Remis</th><th>Administré</th><th>Retour</th><th>Lot / DLC / justif.</th></tr></thead>
    <tbody>${rows}</tbody></table>
    ${sig(stups.remise, 'Remise à la prise en charge')}
    ${sig(stups.retour, 'Retour (rendu patient)')}`
}

export function htmlRapportMedical({ souhait, dar, cibles, meds, injections }) {
  const s = souhait || {}
  const m = s.mission || {}
  const nom = nomBeneficiaire(s)
  const ddn = s.beneficiaire_ddn ? dateBe(s.beneficiaire_ddn) : ''
  const blocs = (cibles || []).map(tableauCible).join('')
  const anciennes = (cibles || []).length
    ? []
    : (dar || []).filter(r => r.genre !== 'note')
  const lignesDar = anciennes.map(r => {
    const genre = GENRES.find(g => g.v === r.genre)?.l || r.genre
    const qui = [r.auteur_prenom, r.auteur_nom].filter(Boolean).join(' ')
    return `<tr><td>${escHtml(dt(r.created_at))}</td><td>${escHtml(genre)}</td><td>${escHtml(qui)}</td><td>${escHtml(r.texte)}</td></tr>`
  }).join('')
  const notes = (dar || []).filter(r => r.genre === 'note').map(r => {
    const qui = [r.auteur_prenom, r.auteur_nom].filter(Boolean).join(' ')
    return `<li>${escHtml(dt(r.created_at))} · ${escHtml(qui)} — ${escHtml(r.texte)}</li>`
  }).join('')
  const soins = (meds || []).map(md => {
    const line = libelleTraitementPrevu(md)
    return line ? `<li>${escHtml(line)}</li>` : ''
  }).filter(Boolean).join('')
  const adminLignes = []
  for (const md of meds || []) {
    const acts = administrationsDepuisMed(md)
    for (const a of acts) {
      adminLignes.push(`<li>${escHtml([
        a.heure,
        md.medicament,
        md.dosage,
        md.voie,
        a.prevue && a.prevue !== a.heure ? `(prévu ${a.prevue})` : '',
        a.stock === 'patient' ? 'stock patient' : a.stock === 'ambulance' ? 'stock ambulance' : '',
      ].filter(Boolean).join(' · '))}</li>`)
    }
  }
  return `<article class="ha-rapport-medical">
    <p class="secret">${escHtml(sujetRapportMedical(s))}</p>
    <h1>Rapport médical — ${escHtml(nom)}</h1>
    <p>${escHtml([ddn && `Né(e) le ${ddn}`, s.beneficiaire_genre, s.beneficiaire_niss && `NISS ${s.beneficiaire_niss}`].filter(Boolean).join(' · '))}</p>
    ${resumeSouhaitHtml(s)}
    ${infosCliniquesHtml(s)}
    ${consentementsHtml(m)}
    ${soins ? `<h2>Traitements prévus</h2><ul>${soins}</ul>` : ''}
    ${adminLignes.length ? `<h2>Traitements administrés</h2><ul>${adminLignes.join('')}</ul>` : '<h2>Traitements administrés</h2><p>Aucune administration enregistrée.</p>'}
    ${stupsHtmlFromMission(m)}
    <h2>Transmissions ciblées</h2>
    ${blocs || (lignesDar ? `<table><thead><tr><th>Quand</th><th>Type</th><th>Auteur</th><th>Texte</th></tr></thead><tbody>${lignesDar}</tbody></table>` : '<p>Aucun problème noté.</p>')}
    ${notes ? `<h2>Notes pour l’équipage</h2><ul>${notes}</ul>` : ''}
    ${protocoleHtml(m, injections)}
    ${m.rapport_medical ? `<h2>Récit de la journée</h2><p>${escHtml(m.rapport_medical)}</p>` : ''}
  </article>`
}

export function texteRapportMedical(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

/** Bannière courte en tête (mail médical). */
export const ALERTE_CONFIDENTIALITE_MAIL = `DOCUMENT MÉDICAL STRICTEMENT CONFIDENTIEL.
Ce message est exclusivement adressé au(x) destinataire(s) indiqué(s) et peut contenir des informations confidentielles, protégées par le secret professionnel.`

/** Siège officiel ASBL (mentions légales heartsangels.be). */
export const SIEGE_ASBL = {
  nom: 'Heart’s Angels ASBL',
  rue: 'Rue des Awirs 249',
  cp: '4400',
  localite: 'Flémalle',
  email: 'app@heartsangels.be',
  emailInfo: 'info@heartsangels.be',
  tel: '+32 4 277 36 42',
  bce: '0537.416.028',
  site: 'https://www.heartsangels.be',
}

/** Pied de mail légal — mails contenant des données patients (ASBL). */
export const PIED_CONFIDENTIALITE_MAIL = `ATTENTION : Les informations contenues dans le présent e-mail sont exclusivement adressées au(x) destinataire(s) de ce message et peuvent contenir des informations confidentielles, protégées par un secret professionnel. L’utilisation de ces informations par d’autres personnes que le(s) destinataire(s) est interdite. Si vous n’êtes pas destinataire de ce message, la publication, la reproduction, la diffusion et/ou la distribution de ces informations auprès de tiers n’est pas autorisée. Merci de supprimer immédiatement ce message (y compris toute pièce jointe), de n’en conserver aucune trace, et de reprendre contact sans délai avec Heart’s Angels ASBL en répondant à cet e-mail (${SIEGE_ASBL.email}).

${SIEGE_ASBL.nom}
${SIEGE_ASBL.rue}
${SIEGE_ASBL.cp} ${SIEGE_ASBL.localite}
BCE : ${SIEGE_ASBL.bce}
${SIEGE_ASBL.email} · ${SIEGE_ASBL.emailInfo}
${SIEGE_ASBL.tel}
${SIEGE_ASBL.site}`

export function htmlPiedConfidentialiteMail() {
  return `<div style="margin-top:28px;padding-top:16px;border-top:1px solid #ccc;color:#555;font-family:Arial,Helvetica,sans-serif;font-size:11.5px;line-height:1.45">
  <p style="margin:0 0 10px"><strong>ATTENTION :</strong> Les informations contenues dans le présent e-mail sont exclusivement adressées au(x) destinataire(s) de ce message et peuvent contenir des informations confidentielles, protégées par un secret professionnel. L’utilisation de ces informations par d’autres personnes que le(s) destinataire(s) est interdite. Si vous n’êtes pas destinataire de ce message, la publication, la reproduction, la diffusion et/ou la distribution de ces informations auprès de tiers n’est pas autorisée. Merci de supprimer immédiatement ce message (y compris toute pièce jointe), de n’en conserver aucune trace, et de reprendre contact sans délai avec Heart’s Angels ASBL en répondant à cet e-mail (<a href="mailto:${SIEGE_ASBL.email}" style="color:#0E4A5A">${SIEGE_ASBL.email}</a>).</p>
  <p style="margin:0;font-weight:700;color:#222">${SIEGE_ASBL.nom}</p>
  <p style="margin:2px 0 0">${SIEGE_ASBL.rue}<br/>${SIEGE_ASBL.cp} ${SIEGE_ASBL.localite}<br/>
  BCE : ${SIEGE_ASBL.bce}<br/>
  <a href="mailto:${SIEGE_ASBL.email}" style="color:#0E4A5A">${SIEGE_ASBL.email}</a>
  · <a href="mailto:${SIEGE_ASBL.emailInfo}" style="color:#0E4A5A">${SIEGE_ASBL.emailInfo}</a><br/>
  ${SIEGE_ASBL.tel}<br/>
  <a href="${SIEGE_ASBL.site}" style="color:#0E4A5A">${SIEGE_ASBL.site}</a></p>
</div>`
}

/**
 * Corps d’e-mail court : le rapport part en PDF joint, pas dans le message.
 * (L’edge injecte aussi alerte + pied de confidentialité si absents.)
 */
export function htmlEmailRapportMedical({ destinatairePrenom, destinataireNom, souhait, nPieces = 1 } = {}) {
  const qui = [destinatairePrenom, destinataireNom].filter(Boolean).join(' ').trim()
  const sujet = sujetRapportMedical(souhait)
  const alerte = `<div style="background:#FCEBEB;border:2px solid #A32D2D;padding:14px 16px;margin:0 0 18px;color:#7A1F1F;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45">
  <strong>DOCUMENT MÉDICAL STRICTEMENT CONFIDENTIEL</strong><br/>
  Ce message est exclusivement adressé au(x) destinataire(s) indiqué(s)${qui ? ` (${escHtml(qui)})` : ''}
  et peut contenir des informations confidentielles, protégées par le secret professionnel.
</div>`
  const salut = qui
    ? `<p style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;margin:0 0 10px">Bonjour ${escHtml(qui)},</p>`
    : ''
  const pieces = nPieces > 1
    ? `${nPieces} pièces jointes PDF`
    : 'une pièce jointe PDF'
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rapport médical</title>
</head><body style="margin:0;padding:16px;background:#fff;color:#222;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.45">
${alerte}
${salut}
<p style="margin:0 0 10px">Veuillez trouver ci-joint le <strong>rapport médical</strong> au format PDF
(${escHtml(sujet)}).</p>
<p style="margin:0 0 10px">Le contenu clinique figure uniquement dans ${escHtml(pieces)} ;
il n’est pas reproduit dans le corps de ce message.</p>
<p style="margin:0 0 10px">Merci de conserver ce document sous secret professionnel.</p>
${htmlPiedConfidentialiteMail()}
</body></html>`
}

export function texteEmailRapportMedical(opts = {}) {
  const qui = [opts?.destinatairePrenom, opts?.destinataireNom].filter(Boolean).join(' ').trim()
  const sujet = sujetRapportMedical(opts?.souhait)
  const n = opts?.nPieces > 1 ? `${opts.nPieces} pièces jointes PDF` : 'une pièce jointe PDF'
  return [
    ALERTE_CONFIDENTIALITE_MAIL,
    '',
    qui ? `Bonjour ${qui},` : null,
    qui ? '' : null,
    `Veuillez trouver ci-joint le rapport médical au format PDF (${sujet}).`,
    `Le contenu clinique figure uniquement dans ${n} ; il n’est pas reproduit dans le corps de ce message.`,
    'Merci de conserver ce document sous secret professionnel.',
    '',
    PIED_CONFIDENTIALITE_MAIL,
  ].filter(x => x != null).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Alerte staff (coord. médicale + informatique) — sans le rapport. */
export function texteAlerteEnvoiRapportStaff({
  expediteurNom, destinataireNom, destinataireEmail, souhaitLabel, lien,
} = {}) {
  return [
    'Notification Heart’s Angels — envoi d’un rapport médical',
    '',
    `Expéditeur : ${expediteurNom || 'Compte'}`,
    `Destinataire : ${destinataireNom || '—'} <${destinataireEmail || ''}>`,
    `Souhait : ${souhaitLabel || '—'}`,
    lien ? `Dossier : ${lien}` : null,
    '',
    'Ce message ne contient pas le rapport médical.',
  ].filter(x => x != null).join('\n')
}

export function htmlAlerteEnvoiRapportStaff(opts = {}) {
  const t = texteAlerteEnvoiRapportStaff(opts)
  const paras = t.split('\n').map(l => (l ? `<p style="margin:0 0 6px">${escHtml(l)}</p>` : '<br/>')).join('')
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"></head>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222;padding:16px">${paras}</body></html>`
}
