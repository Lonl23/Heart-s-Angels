import { useEffect, useState, useRef } from 'react'
import { useNavigate, useParams, useLocation, Navigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth, aMotifPreparationSession, poserMotifPreparationSession } from '@/hooks/useAuth'
import { Page, Card, Btn, Pill, PillFictif, Tabs, Empty, Loading, Flash, TA } from '@/components/ui'
import FormSouhait from './FormSouhait'
import DetailSouhait from './DetailSouhait'
import SuiviTerrain from './SuiviTerrain'
import SuiviEnCours from './SuiviEnCours'
import { fmtDatesSouhait } from './datesSouhait'
import { upsertBeneficiaire, upsertContactRattache } from '@/modules/annuaire/annuaireApi'
import { formaterPrenom, formaterNom } from '@/lib/noms'
import { BoutonJeRecolte } from './Recolteurs'
import { nomsRecolteurs } from './missionSchema'
import {
  STATUTS, PIPELINE, PIPELINE_ENCODE, KANBAN_COLONNES, ATTENTE_RAISONS, DEMANDE_STATUTS,
  stInfo, peutPasserNonRealise, peutChangerStatut, statutFige, libelleStatutFige,
  estSouhaitDemo, estSouhaitFormationPrep,
} from './statuts'
import { envoyerRapportAutoFinSouhait } from './envoyerRapportAutoFinSouhait'
import { envoyerRapportLogistiqueAutoFinSouhait } from './envoyerRapportLogistiqueAutoFinSouhait'

export {
  STATUTS, PIPELINE, PIPELINE_ENCODE, KANBAN_COLONNES, ATTENTE_RAISONS, DEMANDE_STATUTS,
  stInfo, peutPasserNonRealise, statutFige, peutChangerStatut, libelleStatutFige,
  estSouhaitDemo,
}
export { statutsDisponibles } from './statuts'

function replierTexte(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’`-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Chaque mot doit figurer dans le prénom ou le nom (ordre indifférent, accents ignorés). */
function correspondNomPrenom(prenom, nom, q) {
  const needle = replierTexte(q)
  if (!needle) return true
  const p = replierTexte(prenom)
  const n = replierTexte(nom)
  return needle.split(' ').filter(Boolean).every(t => p.includes(t) || n.includes(t))
}

function ChampRechercheNom({ value, onChange, id }) {
  return (
    <div className="ha-souhait-recherche">
      <label htmlFor={id} style={{ fontSize:12.5, color:'var(--text-muted)', display:'block', marginBottom:5 }}>
        Rechercher un souhait
      </label>
      <input
        id={id}
        className="ha-search"
        type="search"
        autoComplete="off"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="Nom et/ou prénom du bénéficiaire"
        aria-label="Rechercher un souhait par nom ou prénom"
        style={{ width:'min(100%, 420px)', maxWidth:'100%' }}
      />
    </div>
  )
}

function MotifAccesPreparation({ onOk, onCancel }) {
  const [motif, setMotif] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  async function envoyer() {
    setBusy(true)
    setErr(null)
    const { data, error } = await supabase.rpc('demander_acces_preparation_souhait', { p_motif: motif })
    setBusy(false)
    if (error || !data?.ok) {
      setErr(data?.error || error?.message || 'Impossible d’enregistrer le motif.')
      return
    }
    poserMotifPreparationSession()
    onOk?.()
  }
  return (
    <Page title="Accès au dossier">
      <Card style={{ maxWidth: 560 }}>
        <p style={{ marginTop: 0, color: 'var(--text)', fontSize: 14, lineHeight: 1.45 }}>
          L’accès libre aux dossiers est réservé aux <strong>récolteurs</strong> et au <strong>coordinateur transport</strong> (et adjoints).
          Pour le reste du staff, un motif est obligatoire : la présidence est prévenue immédiatement.
          Le <strong>souhait de formation</strong> reste accessible sans justificatif.
        </p>
        <TA label="Motif de votre accès au dossier" value={motif} set={setMotif} rows={3} placeholder="Pourquoi devez-vous ouvrir ce dossier ?" />
        {err && <Flash kind="err">{err}</Flash>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Btn onClick={envoyer} disabled={busy}>{busy ? '…' : 'Continuer et prévenir la présidence'}</Btn>
          <Btn kind="soft" onClick={onCancel}>Annuler</Btn>
        </div>
      </Card>
    </Page>
  )
}

export default function Souhaits() {
  const nav = useNavigate()
  const { id } = useParams()
  const loc = useLocation()
  const {
    peutEncoderPatientSouhait, peutGererSouhaits, peutPreparerSouhait,
    estEquipePreparationSouhait, profile,
  } = useAuth()
  const [, setMotifTick] = useState(0)
  const prepOk = peutPreparerSouhait() || aMotifPreparationSession()
  const encoderPatient = peutEncoderPatientSouhait()
  const gerer = peutGererSouhaits()
  const [tab, setTab] = useState('souhaits')
  const [nbDemandes, setNbDemandes] = useState(0)
  const [formationBusy, setFormationBusy] = useState(false)
  /** Dossier formation = pas de motif ; vérif async avant d’afficher l’écran motif. */
  const [estFormationDossier, setEstFormationDossier] = useState(false)
  const [verifFormationFaite, setVerifFormationFaite] = useState(() => !id)
  const nouveau = loc.pathname.endsWith('/nouveau')
  const preparer = loc.pathname.endsWith('/preparer')
  const horsEquipeSansMotif = !prepOk && !estEquipePreparationSouhait()
  // Motif pour nouveau dossier OU ouverture d’un dossier (sauf formation).
  const besoinMotifDossier = horsEquipeSansMotif && (nouveau || !!id)
  const demandeAcces = besoinMotifDossier && !(id && estFormationDossier)

  function ouvrirSouhait(s) {
    const sid = typeof s === 'string' ? s : s?.id
    const statut = typeof s === 'string' ? null : s?.statut
    if (!sid) return
    if ((statut === 'realise' || statut === 'non_realise' || s?.verrouille) && !estSouhaitDemo(s) && !estSouhaitFormationPrep(s)) nav(`/app/souhaits/${sid}`)
    else nav(`/app/souhaits/${sid}/preparer`)
  }

  async function ouvrirFormationPrep() {
    if (formationBusy) return
    setFormationBusy(true)
    const { data, error } = await supabase.rpc('assurer_souhait_formation_preparation')
    setFormationBusy(false)
    if (error) { alert(error.message || 'Impossible d’ouvrir le souhait de formation.'); return }
    if (data) nav(`/app/souhaits/${data}/preparer`)
  }

  useEffect(() => {
    supabase.from('demandes_souhaits').select('id', { count:'exact', head:true }).in('statut', ['nouvelle','en_cours'])
      .then(({ count }) => setNbDemandes(count || 0))
  }, [id, nouveau, tab, loc.pathname])

  useEffect(() => {
    if (!id || !horsEquipeSansMotif) {
      setEstFormationDossier(false)
      setVerifFormationFaite(true)
      return
    }
    let annule = false
    setVerifFormationFaite(false)
    setEstFormationDossier(false)
    supabase.from('souhaits').select('fictif, mission').eq('id', id).maybeSingle()
      .then(({ data }) => {
        if (annule) return
        setEstFormationDossier(estSouhaitFormationPrep(data))
        setVerifFormationFaite(true)
      })
      .catch(() => { if (!annule) setVerifFormationFaite(true) })
    return () => { annule = true }
  }, [id, horsEquipeSansMotif])

  if (besoinMotifDossier && id && !verifFormationFaite) {
    return <Page title="Souhaits"><Loading /></Page>
  }

  if (demandeAcces) {
    return (
      <MotifAccesPreparation
        onOk={() => setMotifTick(t => t + 1)}
        onCancel={() => nav('/app/souhaits')}
      />
    )
  }

  if (nouveau) {
    if (!encoderPatient && !prepOk) return <Navigate to="/app/souhaits" replace />
    return (
      <FormSouhait onDone={(nid) => {
        if (typeof nid === 'string') nav(`/app/souhaits/${nid}/preparer`)
        else nav('/app/souhaits')
      }} />
    )
  }
  if (id) return (
    <DetailSouhait id={id} preparer={preparer}
      onBack={() => nav('/app/souhaits')}
      onPreparer={() => nav(`/app/souhaits/${id}/preparer`)}
      onVoir={() => nav(`/app/souhaits/${id}`)}
    />
  )

  return (
    <Page fill title="Préparation souhait"
      action={tab==='souhaits' ? (
        <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          {gerer && (
            <Btn kind="soft" onClick={ouvrirFormationPrep} disabled={formationBusy}>
              {formationBusy ? '…' : 'Mon souhait de formation'}
            </Btn>
          )}
          {encoderPatient && <Btn onClick={()=>nav('/app/souhaits/nouveau')}>+ Nouveau souhait</Btn>}
        </div>
      ) : null}>
      {!estEquipePreparationSouhait() && !prepOk && gerer && (
        <Flash kind="warn">
          Consultation de la liste seule. Pour ouvrir un dossier, un motif est demandé et la présidence prévenue
          (accès libre : récolteurs et coordinateur transport / adjoints). Le souhait de formation ne demande pas de justificatif.
        </Flash>
      )}
      <Tabs value={tab} onChange={setTab} items={[
        { v:'souhaits', l:'Tableau des souhaits' },
        { v:'demandes', l:'Demandes reçues', badge: nbDemandes },
        ...(gerer ? [
          { v: 'en_cours', l: 'En cours' },
          { v: 'suivi', l: 'Suivi terrain / PAJ' },
        ] : []),
      ]} />
      {tab === 'souhaits' ? <Kanban onOpen={ouvrirSouhait} userId={profile?.id} />
        : tab === 'en_cours' && gerer ? <SuiviEnCours />
        : tab === 'suivi' && gerer ? <SuiviTerrain />
        : <div className="ha-page-scroll"><Demandes onOpen={sid => nav(`/app/souhaits/${sid}/preparer`)} /></div>}
    </Page>
  )
}

function hitCol(x, y) {
  const els = document.elementsFromPoint?.(x, y) || [document.elementFromPoint(x, y)].filter(Boolean)
  for (const el of els) {
    if (el?.closest?.('.ha-kanban-ghost')) continue
    const col = el?.closest?.('[data-col]')?.getAttribute('data-col')
    if (col) return col
  }
  return null
}

function Kanban({ onOpen, userId }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [over, setOver] = useState(null)
  const [drag, setDrag] = useState(null)       // { id, x, y, w, ox, oy }
  const [msg, setMsg] = useState(null)
  const [motif, setMotif] = useState(null)     // { id, from }
  const [motifTxt, setMotifTxt] = useState('')
  const origin = useRef(null)
  const itemsRef = useRef([])
  const onOpenRef = useRef(onOpen)
  itemsRef.current = items
  onOpenRef.current = onOpen

  function visiblePrep(s) {
    // Camille (terrain) : hors préparation.
    if (estSouhaitDemo(s)) return false
    // Formation préparation : hors colonnes — accès uniquement via « Mon souhait de formation ».
    if (estSouhaitFormationPrep(s)) return false
    return true
  }

  async function charger() {
    const [{ data }, { data: verrouilles }] = await Promise.all([
      supabase.from('souhaits').select('*').order('date_souhaitee', { ascending:true, nullsFirst:false }),
      supabase.rpc('lister_souhaits_verrouilles'),
    ])
    const ouverts = (data || []).filter(visiblePrep)
    const ids = new Set(ouverts.map(s => s.id))
    const fermes = (verrouilles || [])
      .filter(s => !ids.has(s.id) && visiblePrep(s))
      .map(s => ({ ...s, verrouille: true }))
    setItems([...ouverts, ...fermes]); setLoading(false)
  }
  useEffect(() => { charger() }, [userId])

  function flash(t, kind='ok') { setMsg({ t, kind }); setTimeout(()=>setMsg(null), 3200) }
  const flashRef = useRef(flash)
  flashRef.current = flash

  function majMissionCarte(id, mission) {
    setItems(list => list.map(s => s.id === id ? { ...s, mission } : s))
  }

  async function appliquer(id, col, extra={}) {
    const item = itemsRef.current.find(s => s.id === id)
    if (!item || item.statut === col) return
    if (estSouhaitDemo(item) || estSouhaitFormationPrep(item)) {
      flash(estSouhaitFormationPrep(item)
        ? 'Souhait de formation — hors colonnes, accessible via le bouton Mon souhait de formation.'
        : libelleStatutFige(item.statut, item), 'warn')
      return
    }
    if (!peutChangerStatut(item.statut, col, item)) {
      if (statutFige(item.statut, item)) flash(libelleStatutFige(item.statut, item), 'warn')
      else if (col === 'non_realise') flash('Une fois en cours, le souhait ne peut plus passer en non réalisé.', 'warn')
      return
    }
    const patch = { statut: col, ...extra }
    if (col === 'realise' && !item.date_realisee) patch.date_realisee = new Date().toISOString().slice(0,10)
    if (item.statut === 'realise' && col !== 'realise') patch.date_realisee = null
    setItems(list => list.map(s => s.id === id ? { ...s, ...patch } : s))
    const { error } = await supabase.from('souhaits').update(patch).eq('id', id)
    if (error) {
      setItems(list => list.map(s => s.id === id ? item : s))
      flash(error.message, 'err')
    } else {
      flash(`Statut : ${stInfo(col).l}`)
      if (col === 'non_realise') await charger()
      if (col === 'terminee_terrain' || col === 'realise') {
        envoyerRapportAutoFinSouhait(id).catch(e => {
          console.warn('envoi auto rapport fin souhait', e)
        })
        envoyerRapportLogistiqueAutoFinSouhait(id).catch(e => {
          console.warn('envoi auto rapport logistique', e)
        })
      }
    }
  }
  const appliquerRef = useRef(appliquer)
  appliquerRef.current = appliquer

  function deposer(s, col) {
    const item = typeof s === 'string' ? itemsRef.current.find(x => x.id === s) : s
    if (!item || !col || item.statut === col) return
    if (estSouhaitDemo(item) || estSouhaitFormationPrep(item) || !peutChangerStatut(item.statut, col, item)) {
      if (estSouhaitFormationPrep(item)) flash('Souhait de formation — hors colonnes.', 'warn')
      else if (estSouhaitDemo(item) || statutFige(item.statut, item)) flash(libelleStatutFige(item.statut, item), 'warn')
      else if (col === 'non_realise') flash('Une fois en cours, le souhait ne peut plus passer en non réalisé.', 'warn')
      return
    }
    if (col === 'non_realise') {
      setMotif({ id: item.id, from: item.statut })
      setMotifTxt(item.mission?.motif_non_realise || '')
      return
    }
    appliquer(item.id, col)
  }
  const deposerRef = useRef(deposer)
  deposerRef.current = deposer

  function onPointerDown(e, s) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.target?.closest?.('a,button')) return
    const r = e.currentTarget.getBoundingClientRect()
    origin.current = {
      s, x: e.clientX, y: e.clientY, r,
      started: false,
      touch: e.pointerType === 'touch',
      el: e.currentTarget, pid: e.pointerId,
    }
    if (e.pointerType !== 'touch') {
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* */ }
    }
  }

  useEffect(() => {
    function onMove(e) {
      const o = origin.current
      if (!o || o.touch) return
      const dist = Math.hypot(e.clientX - o.x, e.clientY - o.y)
      if (!o.started && dist < 8) return
      if (statutFige(o.s.statut, o.s)) {
          if (!o.started) {
            o.started = true
            flashRef.current(libelleStatutFige(o.s.statut, o.s), 'warn')
          }
          return
        }
      if (!o.started) {
        o.started = true
        try { o.el.setPointerCapture(o.pid) } catch { /* */ }
      }
      if (e.cancelable) e.preventDefault()
      setDrag({ id: o.s.id, x: e.clientX, y: e.clientY, w: o.r.width, ox: o.x - o.r.left, oy: o.y - o.r.top })
      setOver(hitCol(e.clientX, e.clientY))
    }
    function onUp(e) {
      const o = origin.current
      if (!o) return
      origin.current = null
      try { o.el.releasePointerCapture?.(o.pid) } catch { /* */ }
      const started = o.started
      const col = started ? hitCol(e.clientX, e.clientY) : null
      setDrag(null)
      setOver(null)
      if (started) {
        if (col && col !== o.s.statut) deposerRef.current(o.s, col)
        return
      }
      if (e.type === 'pointercancel') return
      if (e.target?.closest?.('a,button')) return
      if (!o.touch) onOpenRef.current(o.s)
    }
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onUp, true)
    return () => {
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onUp, true)
    }
  }, [])

  async function confirmerMotif() {
    const t = motifTxt.trim()
    if (!t) { flash('Indiquez le motif de non-réalisation.', 'warn'); return }
    const id = motif.id
    const item = items.find(s => s.id === id)
    setMotif(null)
    await appliquer(id, 'non_realise', { mission: { ...(item?.mission || {}), motif_non_realise: t } })
  }

  if (loading) return <Loading />
  const filtered = items.filter(s => correspondNomPrenom(s.beneficiaire_prenom, s.beneficiaire_nom, q))
  const ghost = drag && items.find(s => s.id === drag.id)

  return (
    <div className="ha-kanban-page">
      <div className="ha-kanban-toolbar" style={{ display:'flex', flexWrap:'wrap', alignItems:'flex-end', gap:12, marginBottom:14 }}>
        <ChampRechercheNom id="recherche-souhaits" value={q} onChange={setQ} />
        <span style={{ fontSize:12.5, color:'var(--text-muted)', paddingBottom:8 }}>Sur téléphone, touchez le bouton sous la carte. Sur ordinateur, glissez la carte pour changer le statut ; un clic (sans glisser) ouvre le dossier. Les souhaits réalisés ou non réalisés restent verrouillés. Camille (terrain) se joue dans Mes souhaits. « Mon souhait de formation » est un dossier fictif personnel pour s’entraîner à la préparation.</span>
      </div>
      {msg && <Flash kind={msg.kind}>{msg.t}</Flash>}
      {motif && (
        <Card className="ha-kanban-toolbar" style={{ marginBottom:14 }}>
          <div style={{ fontWeight:600, color:'var(--heading)', marginBottom:8 }}>Motif de non-réalisation</div>
          <TA label="Pourquoi ce souhait ne sera pas réalisé ?" value={motifTxt} set={setMotifTxt} rows={3} placeholder="Ex. : état de santé, date impossible, souhait retiré…" />
          <div style={{ display:'flex', gap:8 }}>
            <Btn kind="danger" onClick={confirmerMotif}>Confirmer non réalisé</Btn>
            <Btn kind="soft" onClick={()=>setMotif(null)}>Annuler</Btn>
          </div>
        </Card>
      )}
      {items.length === 0 && (
        <Empty title="Aucun souhait pour l'instant" hint="Acceptez une demande reçue, ou créez un souhait avec le bouton ci-dessus." />
      )}
      {items.length > 0 && filtered.length === 0 && (
        <Empty title="Aucun souhait pour ce nom ou prénom" hint="Essayez le prénom seul, le nom seul, ou les deux. Les accents ne comptent pas." />
      )}
      {filtered.length > 0 && (
        <div className="ha-kanban-board">
          {KANBAN_COLONNES.map(col => {
            const st = stInfo(col)
            const list = filtered.filter(s => s.statut === col)
            if (col === 'realise' || col === 'non_realise') {
              list.sort((a, b) => String(b.date_realisee || b.date_souhaitee || b.updated_at || '').localeCompare(String(a.date_realisee || a.date_souhaitee || a.updated_at || '')))
            }
            const vide = col === 'demande_info_externe'
              ? 'Déposez ici — ce n’est pas une attente interne'
              : col === 'non_realise'
                ? 'Déposez ici pour marquer non réalisé'
                : 'Déposez ici'
            return (
              <div key={col} className="ha-kanban-col" data-col={col}>
                <div className="ha-kanban-col-h">
                  <span style={{ width:10, height:10, borderRadius:99, background:st.c, flexShrink:0, marginTop:3 }} />
                  <span>{st.l}</span>
                  <span style={{ fontSize:12, color:'var(--text-muted)', flexShrink:0 }}>{list.length}</span>
                </div>
                <div className={'ha-kanban-drop' + (over===col ? ' is-over' : '')}>
                  {list.map(s => (
                    <CarteSouhait key={s.id} s={s} dragging={drag?.id===s.id}
                      onPointerDown={e=>onPointerDown(e,s)}
                      onOuvrir={() => onOpen(s)}
                      onMission={majMissionCarte} />
                  ))}
                  {list.length === 0 && <div style={{ fontSize:12.5, color:'var(--text-faint)', padding:'10px 6px' }}>{vide}</div>}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {ghost && (
        <div className="ha-kanban-ghost" style={{ left: drag.x - drag.ox, top: drag.y - drag.oy, width: drag.w }}>
          <CarteSouhait s={ghost} />
        </div>
      )}
    </div>
  )
}

function MotifNonRealiseCarte({ s }) {
  const { peutOuvrirArchives } = useAuth()
  if (s.statut !== 'non_realise' || !peutOuvrirArchives()) return null
  const motif = String(s.mission?.motif_non_realise || s.motif_non_realise || '').trim()
  if (!motif) return null
  return (
    <div style={{ fontSize:12, color:'#A32D2D', marginTop:6, lineHeight:1.35, display:'-webkit-box', WebkitLineClamp:4, WebkitBoxOrient:'vertical', overflow:'hidden' }}>
      Motif : {motif}
    </div>
  )
}

function CarteSouhait({ s, dragging, onPointerDown, onOuvrir, onMission }) {
  const recolteurs = nomsRecolteurs(s.mission)
  const verrouille = !!s.verrouille
  const demo = estSouhaitDemo(s)
  const dateAffichee = fmtDatesSouhait(s)
  const titre = verrouille
    ? (s.statut === 'non_realise'
      ? 'Non réalisé — verrouillé. Ouvrir avec le PIN.'
      : 'Réalisé — verrouillé un mois calendrier après la réalisation. Ouvrir avec le PIN.')
    : demo ? 'Souhait de formation — hors préparation (progression dans Mes souhaits).'
    : s.statut === 'realise' ? 'Réalisé — le statut ne se change plus. Cliquez pour le rapport.'
    : s.statut === 'non_realise' ? 'Non réalisé — verrouillé.'
    : 'Touchez le bouton. Sur ordinateur, glissez pour changer le statut.'

  if (verrouille) {
    return (
      <Card clickable className={'ha-kanban-card is-locked' + (dragging ? ' is-origin' : '')} style={{ padding:'12px 14px' }}
        onPointerDown={onPointerDown}
        title={titre}>
        <div style={{ fontWeight:600, color:'var(--text)', fontSize:13.5, marginBottom:5 }}>
          {[s.beneficiaire_prenom, s.beneficiaire_nom].filter(Boolean).join(' ') || '—'}
        </div>
        {s.description && (
          <div style={{ fontSize:12.5, color:'var(--text-2)', lineHeight:1.4, display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden' }}>{s.description}</div>
        )}
        {dateAffichee !== 'Date à définir' && (
          <div style={{ fontSize:11.5, color:'var(--text-muted)', marginTop:6 }}>{dateAffichee}</div>
        )}
        {s.localisation && (
          <div style={{ fontSize:11.5, color:'var(--text-muted)', marginTop:4 }}>{s.localisation}</div>
        )}
        <MotifNonRealiseCarte s={s} />
        {onOuvrir && (
          <button type="button" className="ha-kanban-open"
            onClick={e => { e.preventDefault(); e.stopPropagation(); onOuvrir() }}
            onPointerDown={e => e.stopPropagation()}
            onPointerUp={e => e.stopPropagation()}
            onPointerCancel={e => e.stopPropagation()}>
            Ouvrir ›
          </button>
        )}
      </Card>
    )
  }

  return (
    <Card clickable className={'ha-kanban-card' + (dragging ? ' is-origin' : '') + (statutFige(s.statut, s) ? ' is-locked' : '')} style={{ padding:'12px 14px' }}
      onPointerDown={onPointerDown}
      title={titre}>
      <div style={{ display:'flex', justifyContent:'space-between', gap:6, marginBottom:5 }}>
        <span style={{ fontWeight:600, color:'var(--text)', fontSize:13.5, display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
          {s.beneficiaire_prenom} {s.beneficiaire_nom}
          {s.fictif && <PillFictif />}
        </span>
      </div>
      <div style={{ fontSize:12.5, color:'var(--text-2)', lineHeight:1.4, display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden' }}>{s.description}</div>
      <div style={{ fontSize:11.5, color:'var(--text-muted)', marginTop:6 }}>{dateAffichee}</div>
      {recolteurs && (
        <div style={{ fontSize:11.5, color:'var(--accent-blue, #1BB0CE)', marginTop:4 }}>Récolte : {recolteurs}</div>
      )}
      {s.statut==='en_attente' && s.mission?.attente && (
        <div style={{ display:'flex', gap:4, flexWrap:'wrap', marginTop:5 }}>
          {ATTENTE_RAISONS.filter(r=>s.mission.attente[r.v]).map(r=><span key={r.v} style={{ fontSize:10.5, background:'#FAEEDA', color:'#BA7517', borderRadius:6, padding:'1px 6px', fontWeight:600 }}>{r.l}</span>)}
        </div>
      )}
      <MotifNonRealiseCarte s={s} />
      <BoutonJeRecolte s={s} onMaj={mission => onMission?.(s.id, mission)} />
      {onOuvrir && (
        <button type="button" className="ha-kanban-open"
          onClick={e => { e.preventDefault(); e.stopPropagation(); onOuvrir() }}
          onPointerDown={e => e.stopPropagation()}
          onPointerUp={e => e.stopPropagation()}
          onPointerCancel={e => e.stopPropagation()}>
          {s.statut === 'realise' && !demo ? 'Rapport ›' : 'Préparer ›'}
        </button>
      )}
    </Card>
  )
}

function Demandes({ onOpen }) {
  const { profile } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  useEffect(() => {
    load()
    const ch = supabase
      .channel('ha-demandes-souhaits')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'demandes_souhaits' }, () => { load() })
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])
  async function load() {
    setLoading(true)
    const { data } = await supabase.from('demandes_souhaits').select('*').order('created_at', { ascending:false })
    setItems(data || []); setLoading(false)
  }
  async function refuser(d) { if (!confirm('Refuser cette demande ? Elle disparaîtra de la liste active.')) return; await supabase.from('demandes_souhaits').update({ statut:'refusee' }).eq('id', d.id); load() }
  async function accepter(d) {
    let annuaireId = null
    try {
      annuaireId = await upsertBeneficiaire({
        nom: formaterNom(d.patient_nom),
        prenom: formaterPrenom(d.patient_prenom),
        date_naissance: d.patient_ddn,
        genre: d.patient_genre,
        tel_gsm: d.patient_tel_gsm,
        tel_fixe: d.patient_tel_fixe,
        adresse: d.patient_adresse,
        telephone: d.patient_tel_gsm || d.patient_tel_fixe,
      }, { created_by: profile?.id })
      if (annuaireId && (d.contact_prenom || d.contact_nom)) {
        await upsertContactRattache(annuaireId, {
          prenom: formaterPrenom(d.contact_prenom),
          nom: formaterNom(d.contact_nom),
          lien: d.contact_relation,
          date_naissance: d.contact_ddn,
          tel_gsm: d.contact_telephone,
          tel_fixe: d.contact_tel_fixe,
          adresse: d.contact_adresse,
          email: d.contact_email,
        }, { created_by: profile?.id })
      }
    } catch (e) {
      alert('Annuaire : ' + (e.message || e))
      return
    }
    const medExtra = d.complements?.situation_medicale || ''
    const { data: s, error } = await supabase.from('souhaits').insert({
      beneficiaire_nom: formaterNom(d.patient_nom), beneficiaire_prenom: formaterPrenom(d.patient_prenom), beneficiaire_ddn: d.patient_ddn || null,
      beneficiaire_contact: `${formaterPrenom(d.contact_prenom) || ''} ${formaterNom(d.contact_nom) || ''} ${d.contact_telephone || d.contact_email || ''}`.trim(),
      beneficiaire_annuaire_id: annuaireId,
      beneficiaire_genre: d.patient_genre || null,
      beneficiaire_tel_gsm: d.patient_tel_gsm || null,
      beneficiaire_tel_fixe: d.patient_tel_fixe || null,
      beneficiaire_adresse: d.patient_adresse || null,
      description: d.souhait_description, localisation: d.souhait_lieu, besoins_specifiques: d.equipement_medical,
      notes_medicales: [
        d.mobilite && `Mobilité: ${d.mobilite}`,
        d.allergies && `Allergies: ${d.allergies}`,
        medExtra,
        d.medecin_referent && `Médecin: ${d.medecin_referent}`,
        d.etablissement && `Séjour: ${d.etablissement}`,
      ].filter(Boolean).join('\n'),
      date_souhaitee: d.souhait_date || null, statut: 'nouveau', created_by: profile?.id,
      dates_possibles: d.souhait_date ? [{ debut: d.souhait_date, fin: d.souhait_date }] : [],
      origine: (d.partenaire_id || d.source === 'partenaire') ? 'institution' : 'prive',
      partenaire_id: d.partenaire_id || null,
      fictif: !!d.fictif,
    }).select().single()
    if (error) { alert('Erreur : ' + error.message); return }
    await supabase.from('demandes_souhaits').update({ statut: 'acceptee', souhait_id: s.id }).eq('id', d.id)
    onOpen(s.id)
  }

  if (loading) return <Loading />
  const actives = items.filter(d => d.statut !== 'refusee')
  const filtered = actives.filter(d => correspondNomPrenom(d.patient_prenom, d.patient_nom, q))
  if (actives.length === 0) return <Empty title="Aucune demande en attente" hint="Les formulaires publics et les encodages partenaires apparaissent ici." />

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
      <ChampRechercheNom id="recherche-demandes" value={q} onChange={setQ} />
      {filtered.length === 0 && (
        <Empty title="Aucune demande pour ce nom ou prénom" hint="Essayez le prénom seul, le nom seul, ou les deux." />
      )}
      {filtered.map(d => (
        <Card key={d.id}>
          <div style={{ display:'flex', justifyContent:'space-between', gap:10, flexWrap:'wrap', marginBottom:8 }}>
            <div>
              <div style={{ fontWeight:600, color:'var(--text)', display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                {d.patient_prenom} {d.patient_nom}
                {d.urgence && <Pill color="#A32D2D" bg="#FCEBEB">Urgent</Pill>}
                {d.fictif && <PillFictif />}
              </div>
              <div style={{ fontSize:12.5, color:'var(--text-muted)' }}>Par {d.contact_prenom} {d.contact_nom} · {d.contact_email}
                {d.source === 'partenaire' && ' · Partenaire'}
                {(d.source === 'externe' || d.complements?.origine === 'wordpress') && ' · Site web'}
                {d.fictif && ' · Mission fictive'}
              </div>
            </div>
            <Pill>{DEMANDE_STATUTS[d.statut]?.l || d.statut}</Pill>
          </div>
          <div style={{ fontSize:13.5, color:'var(--text-2)', lineHeight:1.5, marginBottom:10 }}>{d.souhait_description}</div>
          {d.complements?.situation_medicale && (
            <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:8, whiteSpace:'pre-wrap' }}>
              Situation médicale : {d.complements.situation_medicale}
            </div>
          )}
          {d.statut === 'acceptee'
            ? <Pill color="#3B6D11" bg="#EAF3DE">Souhait créé — ouvrez-le dans le tableau</Pill>
            : <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}><Btn kind="ok" onClick={()=>accepter(d)}>Accepter et créer le souhait</Btn><Btn kind="danger" onClick={()=>refuser(d)}>Refuser</Btn></div>}
        </Card>
      ))}
    </div>
  )
}
