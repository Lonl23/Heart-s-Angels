import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Btn, Loading, Flash } from '@/components/ui'
import {
  htmlEmailRapportMedical, texteEmailRapportMedical,
  sujetRapportMedical, ALERTE_CONFIDENTIALITE_MAIL,
} from './rapportMedicalExport.js'
import { genererPdfRapportMedical } from './rapportMedicalPdf.js'
import { envoyerRapportMedical } from '@/lib/envoyerInvitation'
import { injectionsDetresse } from './missionSchema'
import { stupefiantsMission } from './stupefiantsSchema'
import { genererPdfStupefiantsInstitutions, NOM_PDF_STUPS_INSTITUTIONS } from './stupefiantsInstitutionsPdf'
import DestinataireRapportMedical, { preparerDestinataireAvantEnvoi } from './DestinataireRapportMedical'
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

const ALERTE_CONFIDENTIALITE = ALERTE_CONFIDENTIALITE_MAIL

function heure(v) {
  return v ? new Date(v).toLocaleString('fr-BE', { dateStyle: 'short', timeStyle: 'short' }) : ''
}

function libelleDestinataire(t) {
  const nom = [t?.destinataire_prenom, t?.destinataire_nom].filter(Boolean).join(' ')
  return nom || 'Destinataire'
}

function libelleExpediteur(t) {
  return [t?.profiles?.prenom, t?.profiles?.nom].filter(Boolean).join(' ') || 'Compte'
}

export default function EnvoiRapportMedical({ souhaitId, souhait, meds = [], peutExporter, onBack }) {
  const [cibles, setCibles] = useState(null)
  const [notes, setNotes] = useState([])
  const [traces, setTraces] = useState([])
  const [autoDests, setAutoDests] = useState([])
  const [form, setForm] = useState({ prenom: '', nom: '', email: '', sauverAnnuaire: true })
  const [err, setErr] = useState(null)
  const [info, setInfo] = useState(null)
  const [busy, setBusy] = useState(false)

  const sujet = sujetRapportMedical(souhait)
  const estTest = estSouhaitTestPourRapport(souhait)

  async function charger() {
    const { data, error } = await supabase
      .from('souhait_dar_cibles')
      .select('id, probleme, donnee, action, resultat, created_at, updated_at, auteur_id, profiles:auteur_id(prenom, nom)')
      .eq('souhait_id', souhaitId)
      .order('created_at', { ascending: true })
    if (error) setErr(error.message)
    else setCibles(data || [])
    const { data: lignes } = await supabase
      .from('souhait_dar')
      .select('id, genre, texte, created_at, auteur_id, profiles:auteur_id(prenom, nom)')
      .eq('souhait_id', souhaitId)
      .eq('genre', 'note')
      .order('created_at', { ascending: true })
    setNotes(lignes || [])
    if (peutExporter) {
      const { data: tr } = await supabase
        .from('envois_rapport_medical')
        .select('id, email, destinataire_prenom, destinataire_nom, envoye_le, profiles:expediteur_id(prenom, nom)')
        .eq('souhait_id', souhaitId)
        .order('envoye_le', { ascending: false })
      setTraces(tr || [])
    }
    const auto = await collecterDestinatairesAutoRapport(souhaitId, souhait)
    setAutoDests(auto)
  }

  useEffect(() => { charger() }, [souhaitId, peutExporter, souhait?.mission?.equipe_pluri])

  function payloadOpts(dest) {
    const dar = (notes || []).map(r => ({
      ...r,
      auteur_prenom: r.profiles?.prenom,
      auteur_nom: r.profiles?.nom,
    }))
    return {
      souhait,
      dar,
      cibles: cibles || [],
      meds,
      injections: injectionsDetresse(souhait?.mission),
      destinatairePrenom: dest.prenom,
      destinataireNom: dest.nom,
    }
  }

  async function construirePieces(dest) {
    const opts = payloadOpts(dest)
    const pieces = []
    const pdf = await genererPdfRapportMedical(opts)
    pieces.push({ nom_fichier: pdf.nom_fichier, pdf_base64: bytesToBase64(pdf.bytes) })
    const stups = stupefiantsMission(souhait?.mission)
    if (stups.lignes.length) {
      const bytes = await genererPdfStupefiantsInstitutions({ souhait, stups })
      pieces.push({ nom_fichier: NOM_PDF_STUPS_INSTITUTIONS, pdf_base64: bytesToBase64(bytes) })
    }
    return { opts, pieces }
  }

  async function envoyerA(dest, piecesBase) {
    const opts = payloadOpts(dest)
    const pieces = piecesBase || (await construirePieces(dest)).pieces
    const mailOpts = { ...opts, nPieces: pieces.length }
    return envoyerRapportMedical({
      souhaitId,
      email: dest.email,
      destinatairePrenom: dest.prenom,
      destinataireNom: dest.nom,
      sujet,
      html: htmlEmailRapportMedical(mailOpts),
      texte: texteEmailRapportMedical(mailOpts),
      pieces,
    })
  }

  async function envoyer(e) {
    e.preventDefault()
    if (!peutExporter) { setErr('Envoi non autorisé.'); return }
    setBusy(true)
    setErr(null)
    setInfo(null)
    const prep = await preparerDestinataireAvantEnvoi(form)
    if (!prep.ok) { setBusy(false); setErr(prep.error); return }
    const dest = prep.form
    let pieces
    try {
      ;({ pieces } = await construirePieces(dest))
    } catch (errBuild) {
      setBusy(false)
      setErr(`PDF rapport médical : ${errBuild.message || errBuild}`)
      return
    }
    const res = await envoyerA(dest, pieces)
    if (!res.ok) { setBusy(false); setErr(res.error); return }

    const deja = new Set([String(dest.email || '').trim().toLowerCase()])
    const autoOk = []
    const autoKo = []
    if (!estTest) {
      const auto = await collecterDestinatairesAutoRapport(souhaitId, souhait)
      for (const d of auto) {
        const em = String(d.email || '').trim().toLowerCase()
        if (!em || deja.has(em)) continue
        deja.add(em)
        const r = await envoyerA(d, pieces)
        if (r.ok) autoOk.push(d)
        else autoKo.push({ ...d, error: r.error })
      }
    }

    setBusy(false)
    const qui = [dest.prenom, dest.nom].filter(Boolean).join(' ')
    let msg = `Rapport envoyé à ${qui} <${dest.email.trim()}> depuis app@heartsangels.be.`
    if (estTest) {
      msg += ' Souhait de test : pas d’envoi automatique au Dr Goffin ni à l’équipe de soins.'
    } else if (autoOk.length) {
      msg += ` Envoi automatique aussi à : ${autoOk.map(d => `${d.label} <${d.email}>`).join(', ')}.`
    }
    if (autoKo.length) {
      setErr(`Envoi auto partiel : ${autoKo.map(d => `${d.email} (${d.error})`).join(' · ')}`)
    }
    setInfo(msg)
    setForm({ prenom: '', nom: '', email: '', sauverAnnuaire: true })
    charger()
  }

  if (cibles == null) return <div style={{ padding: 16 }}><Loading /></div>

  return (
    <div style={{ padding: '12px 14px 40px' }}>
      {onBack && <Btn kind="soft" onClick={onBack}>← Menu de la mission</Btn>}
      <h1 style={{ fontSize: '1.45rem', color: 'var(--heading)', margin: '12px 0 4px' }}>Envoyer le rapport médical</h1>
      <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
        L’e-mail part de <strong>app@heartsangels.be</strong> avec le rapport en <strong>PDF joint</strong>
        (le contenu n’est pas dans le corps du message). Chaque envoi est tracé ; la coordination médicale et l’informatique
        reçoivent une alerte (sans le rapport).
      </p>
      <div style={{
        background: '#FCEBEB', border: '1.5px solid #A32D2D', borderRadius: 14,
        padding: '12px 14px', color: '#7A1F1F', fontSize: 13.5, marginBottom: 14, whiteSpace: 'pre-wrap',
      }}>
        {ALERTE_CONFIDENTIALITE}
      </div>
      <p style={{ color: '#A32D2D', fontWeight: 800, marginTop: 0 }}>{sujet}</p>
      {estTest ? (
        <Flash kind="warn">Souhait de test / formation : l’envoi automatique au Dr Goffin et à l’équipe de soins est désactivé.</Flash>
      ) : autoDests.length > 0 ? (
        <Flash>
          À l’envoi, le rapport partira aussi automatiquement (e-mails déjà encodés) à :
          {' '}
          {autoDests.map(d => `${d.label} <${d.email}>`).join(' · ')}
        </Flash>
      ) : (
        <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
          Aucun e-mail encodé pour le Dr Goffin ou l’équipe de soins sur ce souhait : pas d’envoi automatique complémentaire.
        </p>
      )}
      {err && <Flash kind="err">{err}</Flash>}
      {info && <Flash>{info}</Flash>}
      {!peutExporter ? (
        <Flash kind="warn">Réservé aux volontaires médicaux du souhait (ou à la coordination médicale). Sur un souhait de test, tout volontaire médical peut s’entraîner à l’envoi.</Flash>
      ) : (
        <form onSubmit={envoyer} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16, padding: 16 }}>
          <DestinataireRapportMedical
            souhaitId={souhaitId}
            souhait={souhait}
            value={form}
            onChange={setForm}
            disabled={busy}
          />
          <Btn type="submit" disabled={busy || !form.email}>{busy ? 'Envoi…' : 'Envoyer le rapport'}</Btn>
        </form>
      )}
      {traces.length > 0 && (
        <section style={{ marginTop: 18 }}>
          <h2 style={{ fontSize: '1.02rem', color: 'var(--heading)', margin: '0 0 8px' }}>Traçabilité des envois</h2>
          <ul style={{ paddingLeft: 18, fontSize: 13.5, margin: 0 }}>
            {traces.map(t => (
              <li key={t.id} style={{ marginBottom: 6 }}>
                {heure(t.envoye_le)} — envoyé par <strong>{libelleExpediteur(t)}</strong>
                {' '}à <strong>{libelleDestinataire(t)}</strong> ({t.email})
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

export { ALERTE_CONFIDENTIALITE }
