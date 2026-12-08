import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Btn, Loading, Flash, inp } from '@/components/ui'
import { htmlDocumentA4, telechargerHtml } from './documentA4'
import {
  htmlRapportMedical, htmlEmailRapportMedical, texteEmailRapportMedical,
  sujetRapportMedical, ALERTE_CONFIDENTIALITE_MAIL,
  administrationsDepuisMed,
} from './rapportMedicalExport.js'
import { genererPdfRapportMedical } from './rapportMedicalPdf.js'
import { envoyerRapportMedical } from '@/lib/envoyerInvitation'
import { injectionsDetresse, equipePluri, personnePluriRemplie, nomPluri } from './missionSchema'
import { stupefiantsMission, nomInfirmierEquipage } from './stupefiantsSchema'
import { synchroniserProtocoleVersTraitements } from './traitementsMission'
import { genererPdfStupefiantsInstitutions, NOM_PDF_STUPS_INSTITUTIONS } from './stupefiantsInstitutionsPdf'
import DestinataireRapportMedical, { preparerDestinataireAvantEnvoi } from './DestinataireRapportMedical'
import MedicamentsMAR from './MedicamentsMAR'
import StupefiantsMission from './StupefiantsMission'
import ModalNouveauDar from './ModalNouveauDar'
import { BESOINS_HENDERSON } from './hendersonBesoins'

function bytesToBase64(bytes) {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(bin)
}

const LETTRES = [
  { k: 'donnee', l: 'D', mot: 'Données' },
  { k: 'action', l: 'A', mot: 'Actions' },
  { k: 'resultat', l: 'R', mot: 'Résultats' },
]

function heure(v) {
  return v ? new Date(v).toLocaleString('fr-BE', { dateStyle: 'short', timeStyle: 'short' }) : ''
}

function champs(l) {
  return {
    probleme: l?.probleme || '',
    donnee: l?.donnee || '',
    action: l?.action || '',
    resultat: l?.resultat || '',
  }
}

function nomProfil(p) {
  return [p?.prenom, p?.nom].filter(Boolean).join(' ') || null
}

function TableauProbleme({ ligne, peutEcrire, onSave, onDelete }) {
  const [f, setF] = useState(() => champs(ligne))
  const sale = useRef(false)
  const [confirm, setConfirm] = useState(false)
  const qui = nomProfil(ligne.profiles) || 'Compte'
  const quiMaj = nomProfil(ligne.maj_profiles)
  const besoinCouleur = BESOINS_HENDERSON.find(b => b.n === ligne.besoin_n)?.couleur

  useEffect(() => {
    if (!sale.current) setF(champs(ligne))
  }, [ligne.id, ligne.updated_at, ligne.probleme, ligne.donnee, ligne.action, ligne.resultat])

  function maj(k, v) {
    sale.current = true
    setF(cur => ({ ...cur, [k]: v }))
  }

  async function sauver() {
    if (!peutEcrire || !sale.current) return
    await onSave(ligne.id, f)
    sale.current = false
  }

  return (
    <section className="ha-dar-probleme">
      <div className="ha-dar-entete">
        <div style={{ flex: 1, minWidth: 0 }}>
          {ligne.besoin_n ? (
            <div style={{
              fontSize: 12, fontWeight: 700, color: besoinCouleur || 'var(--accent)',
              marginBottom: 4,
            }}>
              {ligne.besoin_n}. {ligne.besoin_libelle || 'Besoin Henderson'}
            </div>
          ) : null}
          {peutEcrire ? (
            <input
              value={f.probleme}
              onChange={e => maj('probleme', e.target.value)}
              onBlur={sauver}
              style={{ ...inp, fontWeight: 700, margin: 0 }}
              aria-label="Problème ou plainte"
            />
          ) : (
            <h2>{f.probleme || 'Problème'}</h2>
          )}
        </div>
        <div className="ha-dar-meta" style={{ textAlign: 'right', lineHeight: 1.4 }}>
          <div>Créé {heure(ligne.created_at)} · {qui}</div>
          {quiMaj && ligne.updated_at && ligne.updated_at !== ligne.created_at ? (
            <div style={{ fontSize: 11.5 }}>Modifié {heure(ligne.updated_at)} · {quiMaj}</div>
          ) : null}
        </div>
      </div>
      <table className="ha-dar-table">
        <tbody>
          {LETTRES.map(L => (
            <tr key={L.k}>
              <th scope="row">
                <span className="ha-dar-lettre">{L.l}</span>
                <span className="ha-dar-mot">{L.mot}</span>
              </th>
              <td>
                {peutEcrire ? (
                  <textarea
                    value={f[L.k]}
                    onChange={e => maj(L.k, e.target.value)}
                    onBlur={sauver}
                    rows={3}
                    aria-label={L.mot}
                  />
                ) : (
                  <div className="ha-dar-lecture">{f[L.k] || '—'}</div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {peutEcrire && (
        <div style={{ marginTop: 8 }}>
          {confirm ? (
            <Btn kind="soft" onClick={() => onDelete(ligne.id)}>Confirmer le retrait</Btn>
          ) : (
            <Btn kind="soft" onClick={() => setConfirm(true)}>Retirer ce problème</Btn>
          )}
        </div>
      )}
    </section>
  )
}

export default function DossierDar({
  souhaitId,
  individuel,
  peutEcrire,
  peutNoter,
  peutExporter,
  souhait,
  meds = [],
  onMedsChange,
  onSouhaitMission,
  onBack,
}) {
  const [cibles, setCibles] = useState(null)
  const [notes, setNotes] = useState([])
  const [traces, setTraces] = useState([])
  const [popupDar, setPopupDar] = useState(false)
  const [ajoutBusy, setAjoutBusy] = useState(false)
  const [note, setNote] = useState('')
  const [envoi, setEnvoi] = useState({ prenom: '', nom: '', email: '', sauverAnnuaire: true })
  const [err, setErr] = useState(null)
  const [info, setInfo] = useState(null)
  const [busy, setBusy] = useState(false)
  const [stupsLocal, setStupsLocal] = useState(null)
  const [infirmierEquipageNom, setInfirmierEquipageNom] = useState('')
  const { profile } = useAuth()
  const sujet = sujetRapportMedical(souhait)
  const stups = stupsLocal || stupefiantsMission(souhait?.mission)

  async function saveStupefiants(next) {
    const { error, data } = await supabase.rpc('patch_mission_cle', {
      p_souhait: souhaitId, p_cle: 'stupefiants', p_valeur: next, p_mode: 'set',
    })
    if (error || data?.ok === false) {
      throw new Error(error?.message || data?.error || 'Registre stupéfiants non enregistré.')
    }
    setStupsLocal(next)
    onSouhaitMission?.({ ...(souhait?.mission || {}), stupefiants: next })
  }

  async function charger() {
    const uid = (await supabase.auth.getUser()).data.user?.id
    let qCibles = supabase
      .from('souhait_dar_cibles')
      .select('id, probleme, donnee, action, resultat, besoin_n, besoin_libelle, created_at, updated_at, auteur_id, updated_by, individuel, profiles:auteur_id(prenom, nom), maj_profiles:updated_by(prenom, nom)')
      .eq('souhait_id', souhaitId)
      .order('created_at', { ascending: true })
    let qNotes = supabase
      .from('souhait_dar')
      .select('id, genre, texte, created_at, auteur_id, individuel, profiles:auteur_id(prenom, nom)')
      .eq('souhait_id', souhaitId)
      .eq('genre', 'note')
      .order('created_at', { ascending: true })
    // Formation : chaque compte ne voit que son rapport individuel.
    if (individuel && uid) {
      qCibles = qCibles.eq('individuel', true).eq('auteur_id', uid)
      qNotes = qNotes.eq('individuel', true).eq('auteur_id', uid)
    } else if (!individuel) {
      qCibles = qCibles.or('individuel.is.null,individuel.eq.false')
      qNotes = qNotes.or('individuel.is.null,individuel.eq.false')
    }
    const { data, error } = await qCibles
    if (error) setErr(error.message)
    else setCibles(data || [])
    const { data: lignes, error: errNotes } = await qNotes
    if (errNotes) setErr(errNotes.message)
    else setNotes(lignes || [])
    if (peutExporter) {
      const { data: tr } = await supabase
        .from('envois_rapport_medical')
        .select('id, email, destinataire_prenom, destinataire_nom, envoye_le, profiles:expediteur_id(prenom, nom)')
        .eq('souhait_id', souhaitId)
        .order('envoye_le', { ascending: false })
      setTraces(tr || [])
    }
    const { data: pers } = await supabase
      .from('souhait_personnel')
      .select('role_mission, profiles(prenom, nom, fiche)')
      .eq('souhait_id', souhaitId)
    const affecte = nomInfirmierEquipage(pers || [])
    const moi = [profile?.prenom || profile?.fiche?.prenom, profile?.nom || profile?.fiche?.nom]
      .filter(Boolean).join(' ').trim()
    // Formation sans équipage : préremplir avec le compte médical connecté.
    setInfirmierEquipageNom(affecte || (individuel && moi ? moi : ''))
  }

  useEffect(() => {
    charger()
    const ch = supabase.channel('dar-' + souhaitId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'souhait_dar_cibles', filter: `souhait_id=eq.${souhaitId}` }, () => charger())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'souhait_dar', filter: `souhait_id=eq.${souhaitId}` }, () => charger())
      .subscribe()
    const timer = setInterval(charger, 8000)
    return () => { supabase.removeChannel(ch); clearInterval(timer) }
  }, [souhaitId, individuel])

  async function creerDepuisPopup({ probleme, besoin_n, besoin_libelle }) {
    const titre = String(probleme || '').trim()
    if (!titre) return
    setAjoutBusy(true)
    setErr(null)
    const user = (await supabase.auth.getUser()).data.user
    const { error } = await supabase.from('souhait_dar_cibles').insert({
      souhait_id: souhaitId,
      auteur_id: user?.id,
      updated_by: user?.id,
      probleme: titre,
      besoin_n: besoin_n || null,
      besoin_libelle: besoin_libelle || null,
      donnee: '',
      action: '',
      resultat: '',
      individuel: !!individuel,
    })
    setAjoutBusy(false)
    if (error) { setErr(error.message); return }
    setPopupDar(false)
    charger()
  }

  async function sauver(id, f) {
    const user = (await supabase.auth.getUser()).data.user
    const { error } = await supabase.from('souhait_dar_cibles').update({
      probleme: f.probleme.trim() || 'Problème',
      donnee: f.donnee,
      action: f.action,
      resultat: f.resultat,
      updated_at: new Date().toISOString(),
      updated_by: user?.id || null,
    }).eq('id', id)
    if (error) setErr(error.message)
    else {
      setErr(null)
      charger()
    }
  }

  async function retirer(id) {
    const { error } = await supabase.from('souhait_dar_cibles').delete().eq('id', id)
    if (error) setErr(error.message)
    else charger()
  }

  async function publierNote(e) {
    e.preventDefault()
    const t = note.trim()
    if (!t) return
    const user = (await supabase.auth.getUser()).data.user
    const { error } = await supabase.from('souhait_dar').insert({
      souhait_id: souhaitId,
      auteur_id: user?.id,
      genre: 'note',
      texte: t,
      individuel: !!individuel,
    })
    if (error) { setErr(error.message); return }
    setNote('')
    setErr(null)
    charger()
  }

  function darRows() {
    return (notes || []).map(r => ({
      ...r,
      auteur_prenom: r.profiles?.prenom,
      auteur_nom: r.profiles?.nom,
    }))
  }

  function payloadRapport(destinataire = {}) {
    return {
      souhait,
      dar: darRows(),
      cibles: cibles || [],
      meds,
      injections: injectionsDetresse(souhait?.mission),
      destinatairePrenom: destinataire.prenom,
      destinataireNom: destinataire.nom,
    }
  }

  async function telecharger() {
    const inner = htmlRapportMedical(payloadRapport())
    const html = htmlDocumentA4(
      'Rapport médical',
      inner,
      'h1{font-size:18px;color:#0E4A5A} h2,h3{font-size:13px;color:#0E4A5A} .secret{color:#A32D2D;font-weight:800} table{width:100%;border-collapse:collapse} td,th{border:1px solid #e5e5e5;text-align:left;padding:4px;font-size:12px;vertical-align:top} th{width:2rem;text-align:center}',
    )
    const nom = 'Rapport-medical-' + (souhait?.beneficiaire_prenom || 'mission') + '.html'
    telechargerHtml(nom.replace(/[^\p{L}\p{N}.-]+/gu, '-'), html)
  }

  async function sauverPrises(med, prises) {
    onMedsChange?.(list => (list || meds).map(x => x.id === med.id ? { ...x, prises } : x))
    // Fiche test : prises en session personnelle (effacées au « Recommencer »).
    if (individuel) {
      const { error, data } = await supabase.rpc('formation_appliquer', {
        p_souhait: souhaitId,
        p_op: 'patch',
        p_a: 'med_prises',
        p_b: 'merge',
        p_meta: { [med.id]: prises },
      })
      if (error || data?.ok === false) setErr(error?.message || data?.error || 'Prises non enregistrées.')
      return
    }
    const { error } = await supabase.from('souhait_medicaments').update({ prises }).eq('id', med.id)
    if (error) setErr(error.message)
  }

  async function ajouterTraitementMission(payload) {
    const { data, error } = await supabase.from('souhait_medicaments').insert({
      souhait_id: souhaitId,
      medicament: payload.medicament,
      dosage: payload.dosage,
      voie: payload.voie,
      type_admin: payload.type_admin || 'si_necessaire',
      horaires: payload.horaires,
      posologie_max: payload.posologie_max,
      notes: payload.notes,
      meta: payload.meta || {},
      prises: {},
    }).select('*').single()
    if (error) throw new Error(error.message)
    onMedsChange?.(list => [...(list || meds), data])
  }

  useEffect(() => {
    if (!souhaitId || !souhait?.mission) return
    synchroniserProtocoleVersTraitements(supabase, souhaitId, souhait.mission).then(async r => {
      if (!r?.ok || (!(r.ajoute) && !(r.maj))) return
      const { data } = await supabase.from('souhait_medicaments').select('*').eq('souhait_id', souhaitId)
      if (!data) return
      if (!individuel) {
        onMedsChange?.(() => data)
        return
      }
      const { data: sess } = await supabase.rpc('lire_session_formation', { p_souhait: souhaitId })
      const { fusionMedsDemo } = await import('./formationSession')
      onMedsChange?.(() => fusionMedsDemo(data, sess?.etat))
    })
  }, [souhaitId, souhait?.mission?.protocole_detresse, individuel])

  async function envoyer(e) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    setInfo(null)
    const prep = await preparerDestinataireAvantEnvoi(envoi)
    if (!prep.ok) { setBusy(false); setErr(prep.error); return }
    const dest = prep.form
    const opts = payloadRapport(dest)
    const pieces = []
    try {
      const pdf = await genererPdfRapportMedical(opts)
      pieces.push({ nom_fichier: pdf.nom_fichier, pdf_base64: bytesToBase64(pdf.bytes) })
    } catch (e) {
      setBusy(false)
      setErr(`PDF rapport médical : ${e.message || e}`)
      return
    }
    if (stups.lignes.length) {
      try {
        const bytes = await genererPdfStupefiantsInstitutions({ souhait, stups })
        pieces.push({ nom_fichier: NOM_PDF_STUPS_INSTITUTIONS, pdf_base64: bytesToBase64(bytes) })
      } catch (e) {
        setBusy(false)
        setErr(`Registre stupéfiants : ${e.message || e}`)
        return
      }
    }
    const mailOpts = { ...opts, nPieces: pieces.length }
    const res = await envoyerRapportMedical({
      souhaitId,
      email: dest.email,
      destinatairePrenom: dest.prenom,
      destinataireNom: dest.nom,
      sujet,
      html: htmlEmailRapportMedical(mailOpts),
      texte: texteEmailRapportMedical(mailOpts),
      pieces,
    })
    if (!res.ok) { setBusy(false); setErr(res.error); return }

    setBusy(false)
    const qui = [dest.prenom, dest.nom].filter(Boolean).join(' ')
    setInfo(`Rapport envoyé à ${qui} <${dest.email.trim()}>.`)
    setEnvoi({ prenom: '', nom: '', email: '', sauverAnnuaire: true })
    charger()
  }

  return (
    <div style={{ padding: '12px 14px 40px' }}>
      {onBack && <Btn kind="soft" onClick={onBack}>← Menu de la mission</Btn>}
      <h1 style={{ fontSize: '1.45rem', color: 'var(--heading)', margin: '12px 0 4px' }}>Rapport médical</h1>
      <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
        Un tableau par problème ou plainte du patient : D pour les données, A pour les actions, R pour les résultats. Visible en direct par l’équipage, le partenaire et la coordination médicale.
      </p>
      {err && <Flash kind="err">{err}</Flash>}
      {info && <Flash>{info}</Flash>}
      {cibles == null ? <Loading /> : (
        <>
          {cibles.length === 0 && <p style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>Aucun problème noté pour le moment.</p>}
          {cibles.map(c => (
            <TableauProbleme key={c.id} ligne={c} peutEcrire={peutEcrire} onSave={sauver} onDelete={retirer} />
          ))}
          {peutEcrire && (
            <div style={{ marginTop: 16 }}>
              <Btn onClick={() => setPopupDar(true)}>Nouveau tableau DAR</Btn>
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '8px 0 0' }}>
                Fenêtre : listes des 14 besoins Henderson et sous-catégories, ou recherche rapide. Encodeur et heure enregistrés.
              </p>
            </div>
          )}
          {popupDar && (
            <ModalNouveauDar
              busy={ajoutBusy}
              onClose={() => { if (!ajoutBusy) setPopupDar(false) }}
              onPick={creerDepuisPopup}
            />
          )}
          {(peutEcrire || (meds || []).length > 0) && (
            <section style={{ marginTop: 22 }}>
              <h2 style={{ fontSize: '1rem', color: 'var(--heading)', marginBottom: 8 }}>Traitements prévus et administrés</h2>
              <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
                Même grille que pendant la mission : cochez ce qui a été donné et à quelle heure. Ces administrations figurent dans le rapport envoyé.
              </p>
              {peutEcrire ? (
                <MedicamentsMAR
                  meds={meds || []}
                  onSavePrises={sauverPrises}
                  peutAjouter
                  onAjouterTraitement={ajouterTraitementMission}
                  medecinsSuggestions={(equipePluri(souhait?.mission) || [])
                    .filter(r => r.role === 'medecin' && personnePluriRemplie(r))
                    .map(r => ({ v: nomPluri(r), l: nomPluri(r) }))
                    .filter(x => x.l)}
                  stups={stups}
                  onSaveStups={saveStupefiants}
                />
              ) : (
                <ul style={{ paddingLeft: 18, fontSize: 13.5 }}>
                  {(meds || []).map(md => {
                    const acts = administrationsDepuisMed(md)
                    const base = [md.medicament, md.dosage, md.voie].filter(Boolean).join(' · ')
                    return (
                      <li key={md.id} style={{ marginBottom: 6 }}>
                        {base}
                        {acts.length
                          ? ` — administré : ${acts.map(a => a.heure).join(', ')}`
                          : ' — non administré'}
                      </li>
                    )
                  })}
                  {(meds || []).length === 0 && <li>Aucun traitement encodé.</li>}
                </ul>
              )}
            </section>
          )}
          {(peutEcrire || stups.lignes.length > 0) && (
            <section style={{ marginTop: 22 }}>
              <StupefiantsMission
                mode="all"
                value={stups}
                onSave={saveStupefiants}
                locked={!peutEcrire}
                optionnel={!!individuel}
                souhait={souhait}
                signaturesActives={false}
                peutAjouter={!!peutEcrire}
                infirmierEquipageNom={infirmierEquipageNom}
              />
            </section>
          )}
          <section style={{ marginTop: 22 }}>
            <h2 style={{ fontSize: '1rem', color: 'var(--heading)' }}>Notes pour l’équipage</h2>
            {notes.length === 0
              ? <p style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>Rien pour le moment.</p>
              : notes.map(l => (
                <article key={l.id} style={{ borderLeft: '3px solid var(--accent)', padding: '4px 0 8px 10px', marginBottom: 8 }}>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {heure(l.created_at)} · {[l.profiles?.prenom, l.profiles?.nom].filter(Boolean).join(' ') || 'Compte'}
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{l.texte}</div>
                </article>
              ))}
            {peutNoter && (
              <form onSubmit={publierNote} style={{ marginTop: 8 }}>
                <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} style={{ ...inp, resize: 'vertical' }} placeholder="Note pour l’équipage…" />
                <div style={{ marginTop: 8 }}><Btn type="submit">Publier la note</Btn></div>
              </form>
            )}
          </section>
        </>
      )}
      {peutExporter && (
        <section style={{ marginTop: 22, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16, padding: 16 }}>
          <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>Exporter le rapport médical</h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
            Résumé du souhait, traitements prévus et administrés, DAR. Envoi depuis app@heartsangels.be.
            À la fin du souhait, le rapport part aussi automatiquement au Dr Goffin et à l’équipe de soins si leurs e-mails sont encodés.
          </p>
          <p style={{ color: '#A32D2D', fontWeight: 800 }}>{sujet}</p>
          <div style={{
            background: '#FCEBEB', border: '1px solid #A32D2D', borderRadius: 12,
            padding: '10px 12px', color: '#7A1F1F', fontSize: 12.5, marginBottom: 12, whiteSpace: 'pre-wrap',
          }}>
            {ALERTE_CONFIDENTIALITE_MAIL}
          </div>
          <Btn kind="soft" onClick={telecharger}>Télécharger</Btn>
          <form onSubmit={envoyer} style={{ marginTop: 12 }}>
            <DestinataireRapportMedical
              souhaitId={souhaitId}
              souhait={souhait}
              value={envoi}
              onChange={setEnvoi}
              disabled={busy}
            />
            <Btn type="submit" disabled={busy || !envoi.email}>{busy ? 'Envoi…' : 'Envoyer le rapport'}</Btn>
          </form>
          {traces.length > 0 && (
            <ul style={{ paddingLeft: 18, fontSize: 13.5 }}>
              {traces.map(t => (
                <li key={t.id}>
                  {heure(t.envoye_le)} — {[t.profiles?.prenom, t.profiles?.nom].filter(Boolean).join(' ') || 'Compte'}
                  {' '}→ {[t.destinataire_prenom, t.destinataire_nom].filter(Boolean).join(' ') || 'Destinataire'} ({t.email})
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
