import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Card, Btn, TA, Pill, PillFictif, Tabs, Flash, StatutFlow, Loading, AdresseAffichee, fmtAdresse } from '@/components/ui'
import { GenreIcon } from '@/modules/annuaire/genre'
import { fmtTelephones, formaterNiss, libelleGenre } from '@/modules/annuaire/annuaireSchema'
import { stInfo, ATTENTE_RAISONS, PIPELINE, PIPELINE_ENCODE, statutsDisponibles, peutPasserNonRealise, statutFige, peutChangerStatut, libelleStatutFige, estSouhaitDemo, estSouhaitFormationPrep } from './statuts'
import { fmtDatesSouhait } from './datesSouhait'
import { medecinPluri, nomPluri, nomsRecolteurs } from './missionSchema'
import FormSouhait from './FormSouhait'
import FicheMission from './FicheMission'
import MissionForm from './MissionForm'
import MissionSummary from './MissionSummary'
import RapportJournee from './RapportJournee'
import Suivi from './Suivi'
import { FormPinOuverture } from '@/components/PinArchive'
import { Link } from 'react-router-dom'
import DossierDar from './DossierDar'
import { envoyerRapportAutoFinSouhait } from './envoyerRapportAutoFinSouhait'
import { envoyerRapportLogistiqueAutoFinSouhait } from './envoyerRapportLogistiqueAutoFinSouhait'

export default function DetailSouhait({ id, onBack, onPreparer, onVoir, preparer=false }) {
  const { peutEncoderPatientSouhait, peutProgrammerSouhait, peutOuvrirArchives, profile } = useAuth()
  const coordinationMedicale = (profile?.fiche?.roles_asbl || []).some(r =>
    ['coord_medical', 'coord_medical_adjoint', 'coordinateur_medical'].includes(r)
  )
  const encoderPatient = peutEncoderPatientSouhait()
  const programmer = peutProgrammerSouhait()
  const [s, setS] = useState(null)
  const mode = preparer ? 'edit' : 'view'
  const [tab, setTab] = useState('resume')
  const [tabFixe, setTabFixe] = useState(false)
  const [fiche, setFiche] = useState(false)
  const [msg, setMsg] = useState(null)
  const [motifOpen, setMotifOpen] = useState(false)
  const [motif, setMotif] = useState('')
  const [archive, setArchive] = useState(null)
  const [manque, setManque] = useState(false)
  const [pinMsg, setPinMsg] = useState(null)
  const [pinSaving, setPinSaving] = useState(false)
  const [dossier, setDossier] = useState(false)
  const [medsDar, setMedsDar] = useState([])

  useEffect(() => { load() }, [id])
  useEffect(() => {
    setTabFixe(false)
    setTab('resume')
    setArchive(null)
    setManque(false)
    setPinMsg(null)
    setDossier(false)
    setMedsDar([])
  }, [id])
  useEffect(() => {
    if (preparer && s && statutFige(s.statut, s) && !estSouhaitFormationPrep(s)) onVoir?.()
  }, [preparer, s?.id, s?.statut])
  useEffect(() => {
    if (!dossier || !id) return
    let stop = false
    ;(async () => {
      const { data } = await supabase.from('souhait_medicaments').select('*').eq('souhait_id', id)
      if (stop) return
      const jouette = !!(s?.fictif && s?.mission?.demo_cle)
      if (!jouette) { setMedsDar(data || []); return }
      const { fusionMedsDemo } = await import('./formationSession')
      const { data: sess } = await supabase.rpc('lire_session_formation', { p_souhait: id })
      if (stop) return
      setMedsDar(fusionMedsDemo(data || [], sess?.etat))
    })()
    return () => { stop = true }
  }, [dossier, id, s?.fictif, s?.mission?.demo_cle])
  async function load() {
    const { data } = await supabase.from('souhaits').select('*').eq('id', id).maybeSingle()
    if (data) { setS(data); setArchive(null); setManque(false); return }
    const { data: etat } = await supabase.rpc('etat_souhait_archive', { p_id: id })
    if (etat?.archive) { setS(null); setArchive(etat); setManque(false); return }
    setS(null)
    setManque(true)
  }
  async function ouvrirArchive(pin) {
    setPinSaving(true)
    setPinMsg(null)
    const { data, error } = await supabase.rpc('ouvrir_souhait_archive', { p_id: id, p_pin: pin })
    setPinSaving(false)
    if (error) { setPinMsg({ t: error.message, ok: false }); return }
    if (!data?.ok) { setPinMsg({ t: data?.error || 'Code incorrect.', ok: false }); return }
    await load()
  }
  function flash(t){ setMsg(t); setTimeout(()=>setMsg(null), 3000) }

  async function appliquerStatut(v, missionPatch={}) {
    if (estSouhaitDemo(s)) {
      flash(libelleStatutFige(s.statut, s))
      return
    }
    if (statutFige(s.statut, s) && v !== s.statut) {
      flash(libelleStatutFige(s.statut, s))
      return
    }
    const patch = { statut: v }
    if (v === 'realise' && !s.date_realisee) patch.date_realisee = new Date().toISOString().slice(0,10)
    if (s.statut === 'realise' && v !== 'realise') patch.date_realisee = null
    if (Object.keys(missionPatch).length) {
      const { data: fresh } = await supabase.from('souhaits').select('mission').eq('id', id).single()
      patch.mission = { ...(fresh?.mission || s.mission || {}), ...missionPatch }
    }
    const { error } = await supabase.from('souhaits').update(patch).eq('id', id)
    if (error) { flash(error.message); return }
    setS(x => ({ ...x, ...patch })); flash('Statut mis à jour.')
    if (v === 'terminee_terrain' || v === 'realise') {
      envoyerRapportAutoFinSouhait(id).catch(e => {
        console.warn('envoi auto rapport fin souhait', e)
      })
      envoyerRapportLogistiqueAutoFinSouhait(id).catch(e => {
        console.warn('envoi auto rapport logistique', e)
      })
    }
  }
  function majStatut(v) {
    if (v === s.statut) return
    if (estSouhaitDemo(s) || (!peutChangerStatut(s.statut, v, s) && v !== 'non_realise')) {
      if (estSouhaitDemo(s) || statutFige(s.statut, s)) flash(libelleStatutFige(s.statut, s))
      return
    }
    if (v === 'non_realise') {
      if (!peutPasserNonRealise(s.statut, s)) return
      setMotif(s.mission?.motif_non_realise || '')
      setMotifOpen(true)
      return
    }
    setMotifOpen(false)
    appliquerStatut(v)
  }
  async function confirmerNonRealise() {
    const t = motif.trim()
    if (!t) { alert('Indiquez le motif de non-réalisation.'); return }
    setMotifOpen(false)
    await appliquerStatut('non_realise', { motif_non_realise: t })
    await load()
  }
  async function toggleAttente(key) {
    const { data: fresh } = await supabase.from('souhaits').select('mission').eq('id', id).single()
    const base = fresh?.mission || s.mission || {}
    const att = { ...(base.attente || {}), [key]: !(base.attente?.[key]) }
    const mission = { ...base, attente: att }
    await supabase.from('souhaits').update({ mission }).eq('id', id)
    setS(x => ({ ...x, mission }))
  }

  if (manque) {
    return (
      <div style={{ padding: 24 }}>
        <Flash kind="err">Ce dossier n’existe pas ou vous n’y avez plus accès.</Flash>
        <Btn kind="soft" onClick={onBack}>← Retour</Btn>
      </div>
    )
  }
  if (archive) {
    return (
      <div style={{ padding: 24, maxWidth: 480 }}>
        <Btn kind="soft" onClick={onBack}>← Retour</Btn>
        <h1 style={{ fontSize: '1.4rem', color: 'var(--heading)', margin: '16px 0 8px' }}>
          Dossier verrouillé{archive.beneficiaire_prenom || archive.beneficiaire ? ` — ${archive.beneficiaire_prenom || archive.beneficiaire}` : ''}
        </h1>
        {archive.description && (
          <p style={{ color: 'var(--text)', fontSize: 14, margin: '0 0 6px' }}>{archive.description}</p>
        )}
        {(archive.date_souhaitee || archive.localisation) && (
          <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 12px' }}>
            {[fmtDatesSouhait({ date_souhaitee: archive.date_souhaitee }), archive.localisation].filter(x => x && x !== 'Date à définir').join(' · ')}
          </p>
        )}
        <p style={{ color: 'var(--text-muted)', fontSize: 13.5, lineHeight: 1.45, marginBottom: 16 }}>
          {archive.statut === 'non_realise'
            ? 'Ce souhait non réalisé est verrouillé. Il n’y a plus rien à préparer.'
            : 'Ce souhait réalisé est verrouillé depuis un mois calendrier après sa réalisation.'}
          {archive.peut_ouvrir
            ? ' Saisissez votre code PIN personnel pour l’ouvrir (session de 30 minutes).'
            : ' Seuls le président, la vice-présidente, le responsable informatique et les récolteurs peuvent l’ouvrir.'}
        </p>
        {archive.peut_ouvrir ? (
          <>
            {!archive.a_pin && (
              <p style={{ fontSize: 13.5, marginBottom: 12 }}>
                <Link to="/app/profil" style={{ color: 'var(--accent)', fontWeight: 600 }}>Ouvrir ma fiche</Link> pour créer le code.
              </p>
            )}
            <FormPinOuverture onOuvrir={ouvrirArchive} saving={pinSaving} msg={pinMsg} aPin={!!archive.a_pin} />
          </>
        ) : (
          <Btn kind="soft" onClick={onBack}>Retour aux souhaits</Btn>
        )}
      </div>
    )
  }
  if (!s) return <div style={{ padding:24 }}><Loading /></div>
  if (preparer && statutFige(s.statut, s)) return <div style={{ padding:24 }}><Loading /></div>
  if (fiche) return <FicheMission souhaitId={id} onClose={()=>setFiche(false)} />
  const demo = estSouhaitDemo(s)
  const tabActif = (!tabFixe && s.statut === 'realise') ? 'jour' : tab

  const st = stInfo(s.statut)
  const extras = demo
    ? []
    : [
        ...(['en_cours','terminee_terrain','realise'].includes(s.statut) ? [s.statut] : []),
        ...statutsDisponibles(s.statut, s).filter(k => !PIPELINE.includes(k)),
      ]
  const pipelineStatut = PIPELINE_ENCODE
  const m = s.mission || {}
  const pretHints = []
  if (!(m.vecteurs||[]).length) pretHints.push(m.demo_cle ? 'un vecteur' : 'un vecteur et un équipage')
  if (!m.pec_type && !m.dest_adresse) pretHints.push('le trajet (prise en charge / destination)')

  return (
    <div style={{ padding:'clamp(14px,3vw,24px)', width:'100%', boxSizing:'border-box' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12, flexWrap:'wrap', marginBottom:14 }}>
        <div>
          <Btn kind="soft" onClick={onBack}>← Tous les souhaits</Btn>
          <h1 style={{ fontSize:'1.6rem', color:'var(--heading)', margin:'10px 0 4px', display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
            {s.beneficiaire_genre && <GenreIcon genre={s.beneficiaire_genre} size={26} title={libelleGenre(s.beneficiaire_genre)} />}
            {s.beneficiaire_prenom} {s.beneficiaire_nom}
          </h1>
          <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
            <Pill color={st.c} bg={st.bg}>{st.l}</Pill>
            {s.fictif && <PillFictif />}
            {fmtDatesSouhait(s) !== 'Date à définir' && <span style={{ fontSize:12.5, color:'var(--text-muted)' }}>{fmtDatesSouhait(s)}</span>}
          </div>
        </div>
        <div className="ha-souhait-actions">
          <Btn kind="soft" onClick={()=>setFiche(true)}>Imprimer la fiche</Btn>
          {coordinationMedicale && (
            <Btn kind="soft" onClick={() => setDossier(v => !v)}>{dossier ? 'Fermer le rapport médical' : 'Rapport médical'}</Btn>
          )}
          {statutFige(s.statut, s) && !estSouhaitFormationPrep(s)
            ? null
            : (
              <Btn kind={mode==='edit'?'ok':'primary'} onClick={()=>mode==='edit' ? onVoir?.() : onPreparer?.()}>
                {mode==='edit' ? 'Terminer l\'encodage' : 'Préparer le dossier'}
              </Btn>
            )}
        </div>
      </div>

      {dossier && coordinationMedicale && (
        <DossierDar
          souhaitId={id}
          individuel={!!(s.fictif && s.mission?.demo_cle)}
          peutEcrire
          peutNoter
          peutExporter={!(s.fictif && s.mission?.demo_cle)}
          souhait={s}
          meds={medsDar}
          onMedsChange={setMedsDar}
        />
      )}

      <Card style={{ marginBottom:12, padding:'12px 16px' }}>
        <div style={{ fontSize:12, color:'var(--text-muted)', marginBottom:8 }}>
          {demo
            ? 'Souhait de formation — hors tableau de préparation. Le statut partagé ne bouge plus : chaque volontaire avance seul dans Mes souhaits.'
            : statutFige(s.statut, s)
            ? (s.statut === 'non_realise'
              ? 'Souhait non réalisé — verrouillé, plus rien à préparer.'
              : 'Souhait réalisé — le statut ne peut plus être modifié, les heures de mission sont conservées.')
            : s.statut === 'terminee_terrain'
              ? 'Terminée terrain — l’équipage est rentré. La mission n’est pas clôturée : le staff la passe en Réalisé ici.'
              : `Préparation ${s.statut === 'en_cours' ? '— En cours se pose depuis Mes souhaits' : ''}`}
        </div>
        {!demo && (
          <StatutFlow value={s.statut} info={stInfo} pipeline={pipelineStatut} extras={extras} onPick={majStatut} locked={statutFige(s.statut, s)} />
        )}
        {programmer && !demo && s.statut === 'pret' && pretHints.length > 0 && (
          <div style={{ fontSize:12.5, color:'#BA7517', marginTop:8 }}>Avant le terrain, il manque encore : {pretHints.join(', ')}.</div>
        )}
      </Card>

      {motifOpen && (
        <Card style={{ marginBottom:12 }}>
          <div style={{ fontWeight:600, color:'var(--heading)', marginBottom:8 }}>Motif de non-réalisation</div>
          <TA label="Pourquoi ce souhait ne sera pas réalisé ?" value={motif} set={setMotif} rows={3} placeholder="Ex. : état de santé, date impossible, souhait retiré…" />
          <div style={{ display:'flex', gap:8 }}>
            <Btn kind="danger" onClick={confirmerNonRealise}>Confirmer non réalisé</Btn>
            <Btn kind="soft" onClick={()=>setMotifOpen(false)}>Annuler</Btn>
          </div>
        </Card>
      )}

      {s.fictif && (
        <Flash kind="warn">
          {estSouhaitFormationPrep(s)
            ? 'Souhait de formation préparation — dossier fictif personnel. Vous seul le voyez ; entraînez-vous à l’encodage sans toucher aux vrais souhaits.'
            : s.mission?.demo_cle
            ? 'Souhait de formation fictif — ce n’est pas un vrai patient. Hors préparation collective : chacun le joue dans Mes souhaits, avec une progression personnelle indépendante des autres. L’encodage du dossier (protocole, trajet, institutions) reste partagé pour le staff.'
            : 'Mission fictive — partenaire de démonstration. Ne pas traiter comme un vrai souhait.'}
        </Flash>
      )}
      {s.statut === 'demande_info_externe' && (
        <Flash kind="warn">Demande d’informations externe — ce n’est pas une attente interne du pipeline.</Flash>
      )}
      {s.statut === 'en_attente' && (
        <Card style={{ marginBottom:12, padding:'12px 16px' }}>
          <div style={{ fontSize:12.5, color:'var(--text-muted)', marginBottom:8 }}>En attente de (plusieurs possibles) :</div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {ATTENTE_RAISONS.map(r => { const on = !!s.mission?.attente?.[r.v]; return (
              <button key={r.v} onClick={()=>toggleAttente(r.v)} style={{ padding:'6px 12px', borderRadius:99, border:`1.5px solid ${on?'#BA7517':'var(--border)'}`, background:on?'#FAEEDA':'var(--card)', color:on?'#BA7517':'var(--text-2)', fontSize:12.5, fontWeight:600 }}>{on?'✓ ':''}{r.l}</button>
            )})}
          </div>
        </Card>
      )}
      {s.statut === 'non_realise' && s.mission?.motif_non_realise && peutOuvrirArchives() && (
        <Flash kind="err"><strong>Motif : </strong>{s.mission.motif_non_realise}</Flash>
      )}
      {msg && <Flash>{msg}</Flash>}

      {mode === 'edit' && (
        <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
          {encoderPatient && (
            <Card>
              <div style={{ fontSize:'1rem', fontWeight:700, color:'var(--heading)', marginBottom:12, paddingBottom:8, borderBottom:'1px solid var(--border)' }}>Souhait & bénéficiaire</div>
              <FormSouhait initial={s} inline onPatch={patch => setS(x => ({ ...x, ...patch }))} />
            </Card>
          )}
          {(encoderPatient || programmer) && <MissionForm souhaitId={id} souhait={s} onSouhait={patch => setS(x => ({ ...x, ...patch }))} />}
        </div>
      )}

      {mode === 'view' && (
        <>
          <Tabs value={tabActif} onChange={v => { setTabFixe(true); setTab(v) }} items={[
            { v:'resume', l:'Résumé' },
            { v:'jour', l: s.statut === 'realise' ? 'Rapport du jour' : 'Rapport' },
            { v:'suivi', l:'Suivi interne' },
          ]} />
          {tabActif==='resume' && <Resume s={s} souhaitId={id} onVoirRapport={() => { setTabFixe(true); setTab('jour') }} />}
          {tabActif==='jour' && <RapportJournee s={s} souhaitId={id} flash={flash} onMission={mission => setS(x => ({ ...x, mission }))} />}
          {tabActif==='suivi' && <Suivi souhaitId={id} />}
        </>
      )}
    </div>
  )
}

function Resume({ s, souhaitId, onVoirRapport }) {
  const [extNom, setExtNom] = useState('')
  const [appel, setAppel] = useState(null)
  useEffect(() => {
    supabase.rpc('coordonnees_appel', { p_souhait: souhaitId }).then(({ data }) => setAppel(data?.ok ? data : null))
    if (s.annuaire_externe_id) {
      supabase.from('annuaire').select('nom').eq('id', s.annuaire_externe_id).maybeSingle()
        .then(({ data }) => { if (data?.nom) setExtNom(data.nom) })
    } else if (s.partenaire_id) {
      supabase.from('partenaires').select('nom').eq('id', s.partenaire_id).maybeSingle()
        .then(({ data }) => { if (data?.nom) setExtNom(data.nom) })
    }
  }, [souhaitId, s.annuaire_externe_id, s.partenaire_id])
  const L = ({ k, v }) => v ? <div style={{ marginBottom:8 }}><div style={{ fontSize:12, color:'var(--text-muted)' }}>{k}</div><div style={{ fontSize:13.5, color:'var(--text)', whiteSpace:'pre-wrap' }}>{v}</div></div> : null
  const tels = fmtTelephones({ tel_gsm: s.beneficiaire_tel_gsm, tel_fixe: s.beneficiaire_tel_fixe })
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
      <Card>
        <L k="Origine" v={s.origine === 'institution' ? `Institution${extNom ? ` · ${extNom}` : ''}` : 'Demande privée'} />
        {s.fictif && <L k="Nature" v="Mission fictive (démonstration)" />}
        {appel?.tel && <L k="N° à appeler" v={`${appel.tel}${appel.libelle ? ` (${appel.libelle})` : ''}`} />}
        <L k="Bénéficiaire" v={`${s.beneficiaire_prenom||''} ${s.beneficiaire_nom||''}`.trim()} />
        {s.beneficiaire_genre && (
          <div style={{ marginBottom:8, display:'flex', alignItems:'center', gap:8 }}>
            <div style={{ fontSize:12, color:'var(--text-muted)' }}>Genre</div>
            <GenreIcon genre={s.beneficiaire_genre} title={libelleGenre(s.beneficiaire_genre)} />
            <span style={{ fontSize:13.5 }}>{libelleGenre(s.beneficiaire_genre)}</span>
          </div>
        )}
        {s.beneficiaire_ddn && <L k="Né(e) le" v={new Date(s.beneficiaire_ddn).toLocaleDateString('fr-BE')} />}
        {s.beneficiaire_niss && <L k="Numéro national" v={formaterNiss(s.beneficiaire_niss)} />}
        {tels && <L k="Téléphone" v={tels} />}
        {fmtAdresse(s.beneficiaire_adresse) && (
          <div style={{ marginBottom: 8 }}>
            <AdresseAffichee label="Adresse légale" value={s.beneficiaire_adresse} />
          </div>
        )}
        {s.beneficiaire_contact && <L k="Contact / famille" v={s.beneficiaire_contact} />}
        <L k="Souhait" v={s.description} />
        {s.localisation && (
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Activité</div>
            <div style={{ fontSize: 13.5 }}>{s.localisation}</div>
          </div>
        )}
        {(() => {
          const med = medecinPluri(s.mission)
          if (!med?.tel && !nomPluri(med)) return null
          return <L k="Médecin (équipe pluri)" v={[nomPluri(med), med.tel].filter(Boolean).join(' · ')} />
        })()}
        <L k="Dates" v={fmtDatesSouhait(s) !== 'Date à définir' ? fmtDatesSouhait(s) : null} />
        <L k="Récolteurs" v={nomsRecolteurs(s.mission) || null} />
        <L k="Besoins spécifiques" v={s.besoins_specifiques} />
      </Card>
      {s.statut === 'realise' && (
        <Card>
          <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 6 }}>Rapport de la journée</div>
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 8px' }}>
            Le récit de la mission — distinct du dossier médical (pathologies, traitements prévus).
          </p>
          {s.mission?.rapport_medical || s.mission?.rapport_observations ? (
            <div style={{ fontSize: 13.5, color: 'var(--text-2)', whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {s.mission?.rapport_medical || s.mission?.rapport_observations}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Le compte-rendu terrain n’est pas encore encodé. Vous pouvez le rédiger dans l’onglet Rapport du jour.</div>
          )}
          <div style={{ marginTop: 10 }}>
            <Btn kind="soft" onClick={onVoirRapport}>Ouvrir le rapport du jour ›</Btn>
          </div>
        </Card>
      )}
      {s.notes_medicales && <Flash kind="err"><strong>Notes médicales — </strong>{s.notes_medicales}</Flash>}
      <MissionSummary souhaitId={souhaitId} infoOnly={!['en_cours','realise'].includes(s.statut)} />
    </div>
  )
}
