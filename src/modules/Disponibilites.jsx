import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Btn, F, Sel, Empty, Modal } from '@/components/ui'
import { libelleQualsImplicites, teinteCalendrier, rolesRequisEffectifs, phraseIlManque, rolesManquantsMultiset, estChauffeurFiche } from '@/modules/fiche/ficheSchema'
import { allouerCouverturesCalendrier, cleCouvertureCalendrier } from './disponibilites/couverture'
import GrilleMois from './disponibilites/GrilleMois'
import {
  iso, addDays, todayISO, JOURS, titreMois, titreSemaine, grilleMois, grilleSemaine, grilleJour, packLanes, hhmm,
  estHoraire, plageCalendrier, packTimedDay, PX_HEURE, fmtJourLong, couvreJour,
} from './disponibilites/dates'

const VUES = [
  { v: 'mois', l: 'Mois' },
  { v: 'semaine', l: 'Semaine' },
  { v: 'jour', l: 'Jour' },
]

const DEMI = [
  { v: 'journee_complete', l: 'Journée complète' },
  { v: 'matin', l: 'Matin' },
  { v: 'apres_midi', l: 'Après-midi' },
]
function commeListe(v) {
  if (Array.isArray(v)) return v.map(x => String(x).trim()).filter(Boolean)
  if (v == null || v === '') return []
  return [String(v).trim()].filter(Boolean)
}

function activitesDe(mission, deja) {
  const depuis = commeListe(mission?.categories?.activites)
  return depuis.length ? depuis : commeListe(deja)
}

/** Ville de la prise en charge (domicile / institution), pas la base de départ. */
function villePecDe(mission, deja) {
  const pec = mission?.pec_type === 'Domicile du patient'
    ? mission?.patient_adresse
    : mission?.pec_adresse
  const loc = pec && typeof pec === 'object' ? String(pec.localite || '').trim() : ''
  if (loc) return loc
  return String(deja || '').trim()
}

function textesMission(m) {
  const acts = commeListe(m?.activites)
  const ville = String(m?.ville_pec || m?.ville_base || '').trim()
  const activite = acts.length ? acts.join(', ') : String(m?.lieu || m?.activite || '').trim()
  // Affichage demandé : ville PEC – activité
  if (ville && activite) return `${ville} – ${activite}`
  return ville || activite || 'Souhait'
}

function libelleMission(it) {
  const m = it.ev
  const base = textesMission(m)
  const hRdv = hhmm(m.rdv_base)
  const heures = hRdv
    ? ` · ${hRdv}–24 h`
    : (m.courte_duree && (hhmm(m.heure_debut) || hhmm(m.heure_fin))
      ? ` · ${hhmm(m.heure_debut) || '…'}${hhmm(m.heure_fin) ? '–' + hhmm(m.heure_fin) : '–24 h'}`
      : '')
  const j = it.total <= 1 ? '' : (it.j0 === it.j1 ? ` · j${it.j0}/${it.total}` : ` · j${it.j0}–${it.j1}/${it.total}`)
  const manque = manques(m)
  if (!manque.length) return `${base}${j}${heures}`
  return `${base}${j}${heures} · ${phraseIlManque(manque)}`
}

function couverture(m) {
  const requis = rolesRequisEffectifs(m.roles_requis)
  const manque = rolesManquantsMultiset(requis, m.roles_couverts || [])
  return manque.length ? 'manque' : 'ok'
}

function manques(m) {
  return rolesManquantsMultiset(rolesRequisEffectifs(m.roles_requis), m.roles_couverts || [])
}

function prenomTag(p, mine) {
  if (mine) return 'Moi'
  const nom = [p?.prenom, p?.nom].map(x => String(x || '').trim()).filter(Boolean).join(' ')
  return nom || '?'
}

function marqueChauffeur(p) {
  return estChauffeurFiche(p?.role, p?.fiche) ? ' is-chauffeur' : ''
}

export default function Disponibilites() {
  const { profile, peutVoirToutesDispos, peutEncoderDisposPourAutrui, estVolontaireNonMedical } = useAuth()
  const [retraits, setRetraits] = useState(() => new Set())
  const voirTous = peutVoirToutesDispos() || retraits.size > 0
  const encoderAutrui = peutEncoderDisposPourAutrui()
  const nonMed = estVolontaireNonMedical()
  const [vue, setVue] = useState(() => {
    const v = sessionStorage.getItem('dispo-vue')
    return VUES.some(x => x.v === v) ? v : 'mois'
  })
  const [anchor, setAnchor] = useState(() => new Date())
  const [missions, setMissions] = useState([])
  const [dispos, setDispos] = useState([])
  const [equipe, setEquipe] = useState([])
  const [form, setForm] = useState(null)
  const [err, setErr] = useState(null)

  useEffect(() => {
    let stop = false
    supabase.rpc('mes_retraits_disponibilites').then(({ data, error }) => {
      if (stop || error) return
      setRetraits(new Set((data || []).map(x => (x && typeof x === 'object' ? x.mes_retraits_disponibilites || x.id : x)).filter(Boolean)))
    })
    return () => { stop = true }
  }, [profile?.id])

  const grille = useMemo(() => {
    if (vue === 'semaine') return grilleSemaine(anchor)
    if (vue === 'jour') return grilleJour(anchor)
    return grilleMois(anchor)
  }, [vue, anchor])

  useEffect(() => { sessionStorage.setItem('dispo-vue', vue) }, [vue])
  useEffect(() => { charger() }, [grille.debut, grille.fin, profile?.id, voirTous])
  useEffect(() => {
    if (!encoderAutrui) { setEquipe([]); return }
    supabase.from('profiles').select('id,prenom,nom,role,fiche,actif').neq('role','partenaire').order('nom')
      .then(({ data }) => setEquipe(data || []))
  }, [encoderAutrui])

  async function charger() {
    setErr(null)
    const { data: miss, error: e1 } = await supabase.rpc('calendrier_missions', { p_debut: grille.debut, p_fin: grille.fin })
    if (e1) setErr(e1.message)
    let rows = Array.isArray(miss) ? miss : []
    let d0 = grille.debut
    let d1 = grille.fin
    for (const m of rows) {
      const a = String(m.date_debut || '').slice(0, 10)
      const b = String(m.date_fin || m.date_debut || '').slice(0, 10)
      if (a && a < d0) d0 = a
      if (b && b > d1) d1 = b
    }
    let q = supabase.from('disponibilites')
      .select('id,user_id,date_debut,date_fin,demi_journee,commentaire,profiles(prenom,nom,role,fiche)')
      .lte('date_debut', d1).gte('date_fin', d0).order('date_debut')
    if (!voirTous) q = q.eq('user_id', profile?.id)
    const dispoRes = await q
    if (dispoRes.error) setErr(dispoRes.error.message)
    const ids = rows.map(m => m.souhait_id).filter(Boolean)
    if (ids.length) {
      const [{ data: extra }, { data: pers }] = await Promise.all([
        supabase.from('souhaits').select('id, mission, fictif').in('id', ids),
        supabase.from('souhait_personnel').select('souhait_id, user_id, vecteur_id, profiles(role,fiche)').in('souhait_id', ids),
      ])
      const byMeta = Object.fromEntries((extra || []).map(s => [s.id, s]))
      const by = Object.fromEntries((extra || []).map(s => [s.id, s.mission || {}]))
      const persBy = {}
      for (const e of pers || []) (persBy[e.souhait_id] ||= []).push(e)
      // Filet UI : exclure formations / fictifs si l’RPC n’a pas encore été mis à jour
      rows = rows.filter(m => {
        const s = byMeta[m.souhait_id]
        if (!s) return true
        if (s.fictif) return false
        if (s.mission?.demo_cle) return false
        return true
      })
      const covByRow = allouerCouverturesCalendrier(rows, by, persBy, dispoRes.data || [])
      rows = rows.map(m => {
        const mission = by[m.souhait_id]
        const cov = covByRow.get(cleCouvertureCalendrier(m))
        const villePec = villePecDe(mission, m.ville_pec || m.ville_base)
        const base = {
          ...m,
          activites: activitesDe(mission, m.activites),
          ville_pec: villePec,
          ville_base: villePec,
          rdv_base: m.rdv_base || mission?.rdv_base || null,
        }
        if (!cov) return base
        return {
          ...base,
          roles_requis: cov.requis.length ? cov.requis : rolesRequisEffectifs(m.roles_requis),
          roles_couverts: cov.couverts,
        }
      })
    }
    setMissions(rows)
    setDispos(dispoRes.data || [])
  }

  function aller(delta) {
    setAnchor(a => {
      if (vue === 'jour') return addDays(a, delta)
      if (vue === 'semaine') return addDays(a, delta * 7)
      return new Date(a.getFullYear(), a.getMonth() + delta, 1)
    })
  }
  function titrePeriode() {
    if (vue === 'jour') return fmtJourLong(anchor)
    if (vue === 'semaine') return titreSemaine(anchor)
    return titreMois(anchor)
  }
  function peutEditer(d) {
    return d?.user_id === profile?.id || encoderAutrui
  }
  function peutRetirer(d) {
    return !!(d?.user_id && retraits.has(d.user_id))
  }
  function nouveauForm(dayIso, extra = {}) {
    return {
      user_id: encoderAutrui ? '' : profile?.id,
      date_debut: dayIso,
      date_fin: dayIso,
      demi_journee: 'journee_complete',
      commentaire: '',
      ...extra,
    }
  }
  function clicJour(day) {
    const id = iso(day)
    if (encoderAutrui) {
      setForm(nouveauForm(id, { jour: id }))
      return
    }
    const exist = dispos.find(d => d.user_id === profile?.id && couvreJour(d, id))
    setForm(exist ? { ...exist, jour: id } : nouveauForm(id, { jour: id }))
  }
  function clicDispo(d) {
    if (peutEditer(d)) setForm({ ...d, jour: d.date_debut })
  }
  async function supprimer(d) {
    if (!peutRetirer(d)) return
    if (!confirm('Retirer cette inscription ? Seuls le N+1 et le N+2 peuvent le faire.')) return
    const { error } = await supabase.from('disponibilites').delete().eq('id', d.id)
    if (error) { alert(error.message); return }
    charger()
  }

  const sousTitre = encoderAutrui
    ? 'Cliquez un jour pour encoder la disponibilité d’un volontaire de terrain. Les équipes informatique, logistique, transport, bénévoles, récolte et présidence remplissent leur propre calendrier.'
    : voirTous
      ? 'Cliquez un jour pour indiquer vos disponibilités. Une disponibilité = la journée (ou le créneau) choisi.'
      : nonMed
        ? 'Vos jours. Seules les missions qui demandent un volontaire non médical apparaissent — avec ce qui manque, sans nom de patient.'
        : 'Cliquez un jour pour indiquer vos disponibilités. Un séjour de plusieurs jours n’est complet que si le même équipage est dispo tous les jours. Une inscription ne se retire pas soi-même.'

  const today = todayISO()
  const jourForm = form?.jour || form?.date_debut
  const disposDuJour = jourForm ? dispos.filter(d => couvreJour(d, jourForm)) : []
  const missionsDuJour = jourForm ? missions.filter(m => couvreJour(m, jourForm)) : []

  return (
    <Page title="Disponibilités" subtitle={sousTitre}
      action={<Btn onClick={() => clicJour(new Date())}>{encoderAutrui ? '+ Disponibilité' : '+ Me rendre disponible'}</Btn>}>

      <div className="ha-cal-toolbar">
        <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
          <Btn kind="soft" onClick={() => aller(-1)}>←</Btn>
          <Btn kind="soft" onClick={() => setAnchor(new Date())}>Aujourd’hui</Btn>
          <Btn kind="soft" onClick={() => aller(1)}>→</Btn>
        </div>
        <div className="ha-cal-titre">{titrePeriode()}</div>
        <div className="ha-cal-vues" role="tablist" aria-label="Vue du calendrier">
          {VUES.map(x => (
            <button key={x.v} type="button" role="tab" aria-selected={vue === x.v}
              className={'ha-tab-like' + (vue === x.v ? ' is-on' : '')}
              onClick={() => setVue(x.v)}>{x.l}</button>
          ))}
        </div>
      </div>

      {err && <div className="ha-flash ha-flash-err">{err}</div>}

      {form && (
        <FormDispo form={form} setForm={setForm} profile={profile} equipe={equipe}
          encoderAutrui={encoderAutrui} peutRetirer={peutRetirer(form)}
          disposDuJour={disposDuJour} missionsDuJour={missionsDuJour}
          onPickDispo={d => setForm({ ...d, jour: jourForm })}
          onDone={() => { setForm(null); charger() }} />
      )}

      <div className="ha-cal-legend">
        <span><i className="ha-cal-dot ambu" /> Ambulancier(ère)</span>
        <span><i className="ha-cal-dot infi" /> Infirmier(ère)</span>
        <span><i className="ha-cal-dot dual" /> Infirmier(ère) et ambulancier(ère)</span>
        <span><i className="ha-cal-dot chauffeur" /> Sélection médicale (chauffeur)</span>
        <span><i className="ha-cal-dot peach" /> Autres volontaires</span>
        <span><i className="ha-cal-dot miss-no" /> Souhait incomplet</span>
        <span><i className="ha-cal-dot miss-ok" /> Souhait complet</span>
      </div>
      <p className="ha-cal-regle">Une inscription ne se retire pas soi-même : seuls le N+1 et le N+2 peuvent la retirer. Si le souhait est annulé, la disponibilité reste pour une autre date identique.</p>

      <div className="ha-cal-scroll">
        {vue === 'semaine' ? (
          <SemaineHoraire weekStart={grille.weeks[0]} today={today}
            missions={missions} dispos={dispos} moi={profile?.id}
            encoderAutrui={encoderAutrui}
            onJour={clicJour} onDispo={clicDispo} onSuppr={supprimer} peutRetirer={peutRetirer} />
        ) : vue === 'jour' ? (
          <VueJour day={anchor} today={today}
            missions={missions} dispos={dispos} moi={profile?.id}
            encoderAutrui={encoderAutrui}
            onJour={clicJour} onDispo={clicDispo} onSuppr={supprimer} peutRetirer={peutRetirer} />
        ) : (
          <GrilleMois weeks={grille.weeks} anchor={anchor} today={today} onJour={clicJour}
            renderJour={(id) => {
              const dJour = dispos.filter(d => couvreJour(d, id))
              const mJour = missions.filter(m => couvreJour(m, id))
              const pills = []
              for (const m of mJour) {
                const cov = couverture(m)
                const manque = manques(m)
                const txt = textesMission(m)
                pills.push({
                  key: 'm' + m.souhait_id + m.date_debut,
                  cls: 'ha-mois-pill mission ' + (cov === 'ok' ? 'is-complet' : 'is-incomplet'),
                  label: txt,
                  sous: manque.length ? phraseIlManque(manque) : 'Équipage complet',
                  title: libelleMission({ ev: m, total: 1, j0: 1, j1: 1 }),
                })
              }
              for (const d of dJour) {
                const mine = d.user_id === profile?.id
                const p = d.profiles
                const teinte = teinteCalendrier(p?.role, p?.fiche, d.user_id)
                const quals = libelleQualsImplicites(p?.role, p?.fiche)
                pills.push({
                  key: 'd' + d.id,
                  cls: 'ha-mois-pill dispo-' + teinte + marqueChauffeur(p),
                  label: prenomTag(p, mine),
                  sous: quals,
                  title: [prenomTag(p, mine), quals].filter(Boolean).join(' · '),
                  onClick: peutEditer(d) ? (e) => { e.stopPropagation(); clicDispo(d) } : undefined,
                })
              }
              return (
                <>
                  {pills.map(p => (
                    <button key={p.key} type="button" className={p.cls} title={p.title}
                      onClick={e => { e.stopPropagation(); p.onClick?.(e) }}>
                      <span className="ha-mois-pill-l1">{p.label}</span>
                      {p.sous && <span className="ha-mois-pill-l2">{p.sous}</span>}
                    </button>
                  ))}
                </>
              )
            }} />
        )}
      </div>

      {missions.length === 0 && dispos.length === 0 && !form && (
        <Empty title="Rien sur cette période" hint="Cliquez un jour pour encoder une disponibilité. Les missions (lieu ou activité, sans nom de patient) s’afficheront ici." />
      )}

      <button type="button" className="ha-fab" onClick={() => clicJour(new Date())} aria-label="Ajouter une disponibilité">+</button>
    </Page>
  )
}

function ChipMission({ it }) {
  const cov = couverture(it.ev)
  const cls = 'ha-cal-ev mission ' + (cov === 'ok' ? 'is-complet' : 'is-incomplet')
  const txt = libelleMission(it)
  return (
    <div className={cls} style={{ gridColumn: `${it.col + 1} / span ${it.span}` }} title={txt}>
      {txt}
    </div>
  )
}

function ChipDispo({ it, moi, encoderAutrui, peutRetirer, onDispo, onSuppr }) {
  const mine = it.ev.user_id === moi
  const editable = mine || encoderAutrui
  const retirable = peutRetirer?.(it.ev)
  const p = it.ev.profiles
  const quals = libelleQualsImplicites(p?.role, p?.fiche)
  const nom = prenomTag(p, mine)
  const label = quals ? `${nom} · ${quals}` : nom
  const teinte = teinteCalendrier(p?.role, p?.fiche, it.ev.user_id)
  return (
    <button type="button"
      className={'ha-cal-ev dispo-' + teinte + marqueChauffeur(p)}
      style={{ gridColumn: `${it.col + 1} / span ${it.span}`, cursor: editable ? 'pointer' : 'default' }}
      title={label}
      onClick={() => editable ? onDispo(it.ev) : null}
      onContextMenu={e => { if (retirable) { e.preventDefault(); onSuppr(it.ev) } }}>
      {label}
    </button>
  )
}

function libelleDemi(v) {
  if (v === 'matin') return 'Matin'
  if (v === 'apres_midi') return 'Après-midi'
  return 'Journée'
}

function creneauDemi(v) {
  if (v === 'matin') return { start: 8 * 60, end: 13 * 60 }
  if (v === 'apres_midi') return { start: 13 * 60, end: 18 * 60 }
  return null
}

function TagPersonne({ d, moi, encoderAutrui, peutRetirer, onDispo, onSuppr, className }) {
  const mine = d.user_id === moi
  const editable = mine || encoderAutrui
  const retirable = peutRetirer?.(d)
  const p = d.profiles
  const teinte = teinteCalendrier(p?.role, p?.fiche, d.user_id)
  const nom = prenomTag(p, mine)
  const quals = libelleQualsImplicites(p?.role, p?.fiche)
  const demi = libelleDemi(d.demi_journee)
  const title = [nom, quals, demi].filter(Boolean).join(' · ')
  return (
    <button type="button"
      className={'ha-mois-pill dispo-' + teinte + marqueChauffeur(p) + (className ? ' ' + className : '')}
      title={title}
      style={{ cursor: editable ? 'pointer' : 'default', width: 'auto' }}
      onClick={e => { e.stopPropagation(); if (editable) onDispo(d) }}
      onContextMenu={e => { if (retirable) { e.preventDefault(); onSuppr(d) } }}>
      <span className="ha-mois-pill-l1">{nom}{d.demi_journee && d.demi_journee !== 'journee_complete' ? ` · ${demi}` : ''}</span>
      {quals && <span className="ha-mois-pill-l2">{quals}</span>}
    </button>
  )
}

function VueJour({ day, today, missions, dispos, moi, encoderAutrui, peutRetirer, onJour, onDispo, onSuppr }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])
  const id = iso(day)
  const dJour = dispos.filter(d => couvreJour(d, id))
  const mJour = missions.filter(m => couvreJour(m, id))
  const creneaux = dJour.filter(d => creneauDemi(d.demi_journee))
  const journeeMiss = mJour.filter(m => !estHoraire(m))
  const horaires = mJour.filter(estHoraire)
  const { h0, h1 } = plageCalendrier()
  const px = PX_HEURE
  const gridH = (h1 - h0) * px
  const heures = []
  for (let h = h0; h <= h1; h++) heures.push(h)
  const nowIso = iso(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const nowTop = ((nowMin - h0 * 60) / 60) * px
  const showNow = id === nowIso && nowMin >= h0 * 60 && nowMin <= h1 * 60
  const blocks = packTimedDay(horaires, id)
  function packDemi(list) {
    const n = Math.max(1, list.length)
    return list.map((d, i) => ({ ev: d, ...creneauDemi(d.demi_journee), col: i, cols: n }))
  }
  const demiBlocks = [
    ...packDemi(creneaux.filter(d => d.demi_journee === 'matin')),
    ...packDemi(creneaux.filter(d => d.demi_journee === 'apres_midi')),
  ]

  return (
    <div className="ha-jour">
      <button type="button" className={'ha-jour-head' + (id === today ? ' is-today' : '')} onClick={() => onJour(day)}>
        <span className={'ha-mois-num' + (id === today ? ' is-today' : '')}>{day.getDate()}</span>
        <span className="ha-jour-titre">{fmtJourLong(id)}</span>
        <span className="ha-jour-hint">Cliquer pour encoder</span>
      </button>

      <div className="ha-jour-bloc">
        <div className="ha-jour-lab">Disponibles</div>
        {dJour.length === 0
          ? <p className="ha-jour-vide">Personne n’a encore indiqué être disponible.</p>
          : (
            <div className="ha-jour-tags">
              {dJour.map(d => (
                <TagPersonne key={d.id} d={d} moi={moi} encoderAutrui={encoderAutrui} peutRetirer={peutRetirer} onDispo={onDispo} onSuppr={onSuppr} />
              ))}
            </div>
          )}
      </div>

      {journeeMiss.length > 0 && (
        <div className="ha-jour-bloc">
          <div className="ha-jour-lab">Missions (journée)</div>
          <div className="ha-jour-tags">
            {journeeMiss.map(m => {
              const cov = couverture(m)
              const txt = textesMission(m)
              const manque = manques(m)
              return (
                <span key={m.souhait_id + m.date_debut}
                  className={'ha-mois-pill mission ' + (cov === 'ok' ? 'is-complet' : 'is-incomplet')}
                  title={libelleMission({ ev: m, total: 1, j0: 1, j1: 1 })}
                  style={{ width: 'auto' }}>
                  <span className="ha-mois-pill-l1">{txt}</span>
                  <span className="ha-mois-pill-l2">{manque.length ? phraseIlManque(manque) : 'Équipage complet'}</span>
                </span>
              )
            })}
          </div>
        </div>
      )}

      <div className="ha-cal ha-cal-horaire is-jour" onClick={() => onJour(day)}>
        <div className="ha-cal-h-row ha-cal-h-body">
          <div className="ha-cal-h-hours" style={{ height: gridH }}>
            {heures.map(h => (
              <div key={h} className="ha-cal-h-tick" style={{ top: (h - h0) * px }}>
                {String(h).padStart(2, '0')} h
              </div>
            ))}
          </div>
          <div className="ha-cal-h-days" style={{ height: gridH }}>
            <div className={'ha-cal-h-col' + (id === today ? ' is-today' : '')}>
              {heures.filter(h => h < h1).map(h => (
                <div key={h} className="ha-cal-h-line" style={{ top: (h - h0) * px }} />
              ))}
              <div className="ha-cal-h-line" style={{ top: gridH }} />
              {showNow && <div className="ha-cal-h-now" style={{ top: nowTop }} />}
              {demiBlocks.map(it => {
                const top = Math.max(0, ((it.start - h0 * 60) / 60) * px)
                const bot = Math.min(gridH, ((it.end - h0 * 60) / 60) * px)
                if (bot <= 0 || top >= gridH) return null
                const p = it.ev.profiles
                const teinte = teinteCalendrier(p?.role, p?.fiche, it.ev.user_id)
                const mine = it.ev.user_id === moi
                const editable = mine || encoderAutrui
                const nom = prenomTag(p, mine)
                const quals = libelleQualsImplicites(p?.role, p?.fiche)
                const w = 100 / it.cols
                const left = it.col * w
                return (
                  <button key={'demi-' + it.ev.id} type="button"
                    className={'ha-cal-h-ev dispo-' + teinte + marqueChauffeur(p)}
                    style={{ top, height: Math.max(px * 0.65, bot - top), left: `calc(${left}% + 2px)`, width: `calc(${w}% - 4px)` }}
                    title={[nom, quals, libelleDemi(it.ev.demi_journee)].filter(Boolean).join(' · ')}
                    onClick={e => { e.stopPropagation(); if (editable) onDispo(it.ev) }}>
                    {nom} · {libelleDemi(it.ev.demi_journee)}{quals ? ` · ${quals}` : ''}
                  </button>
                )
              })}
              {blocks.map(it => {
                const cov = couverture(it.ev)
                const top = Math.max(0, ((it.start - h0 * 60) / 60) * px)
                const bot = Math.min(gridH, ((it.end - h0 * 60) / 60) * px)
                if (bot <= 0 || top >= gridH) return null
                const hgt = Math.max(px * 0.65, bot - top)
                const w = 100 / it.cols
                const left = it.col * w
                const txt = libelleMission({ ev: it.ev, total: 1, j0: 1, j1: 1 })
                return (
                  <div key={`${it.ev.souhait_id}-${it.ev.date_debut}`}
                    className={'ha-cal-h-ev mission ' + (cov === 'ok' ? 'is-complet' : 'is-incomplet')}
                    style={{ top, height: hgt, left: `calc(${left}% + 2px)`, width: `calc(${w}% - 4px)` }}
                    title={txt}
                    onClick={e => e.stopPropagation()}>
                    {txt}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function SemaineHoraire({ weekStart, today, missions, dispos, moi, encoderAutrui, peutRetirer, onJour, onDispo, onSuppr }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  const days = [0,1,2,3,4,5,6].map(i => addDays(weekStart, i))
  const journee = missions.filter(m => !estHoraire(m))
  const horaires = missions.filter(estHoraire)
  const missLanes = packLanes(journee.map(m => ({ ...m, kind:'mission' })), weekStart)
  const dispoLanes = packLanes(dispos.map(d => ({
    ...d, kind:'dispo', date_debut: d.date_debut, date_fin: d.date_fin || d.date_debut,
  })), weekStart)
  const { h0, h1 } = plageCalendrier()
  const px = PX_HEURE
  const gridH = (h1 - h0) * px
  const heures = []
  for (let h = h0; h <= h1; h++) heures.push(h)

  const nowIso = iso(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const nowTop = ((nowMin - h0 * 60) / 60) * px
  const showNow = days.some(d => iso(d) === nowIso) && nowMin >= h0 * 60 && nowMin <= h1 * 60

  return (
    <div className="ha-cal ha-cal-horaire">
      <div className="ha-cal-h-row ha-cal-h-sticky">
        <div className="ha-cal-h-gutter" />
        {days.map((day, i) => {
          const id = iso(day)
          const we = i >= 5
          return (
            <button key={id} type="button"
              className={'ha-cal-h-head' + (we ? ' is-we' : '') + (id === today ? ' is-today' : '')}
              onClick={() => onJour(day)}>
              <span className="ha-cal-h-dow">{JOURS[i]}</span>
              <span className="ha-cal-h-date">{day.getDate()}</span>
            </button>
          )
        })}
      </div>

      <div className="ha-cal-h-row ha-cal-h-allday">
        <div className="ha-cal-h-gutter"><span className="ha-cal-h-label">Journée</span></div>
        <div className="ha-cal-h-allday-body">
          {missLanes.map((lane, li) => (
            <div key={'m'+li} className="ha-cal-lane">
              {lane.map(it => <ChipMission key={`${it.ev.souhait_id}-${it.ev.date_debut}`} it={it} />)}
            </div>
          ))}
          {dispoLanes.map((lane, li) => (
            <div key={'d'+li} className="ha-cal-lane">
              {lane.map(it => (
                <ChipDispo key={it.ev.id} it={it} moi={moi} encoderAutrui={encoderAutrui} peutRetirer={peutRetirer} onDispo={onDispo} onSuppr={onSuppr} />
              ))}
            </div>
          ))}
          <div className="ha-cal-days ha-cal-h-allday-hit">
            {days.map(day => {
              const we = day.getDay() === 0 || day.getDay() === 6
              const id = iso(day)
              return (
                <button key={id} type="button"
                  className={'ha-cal-day' + (we ? ' is-we' : '') + (id === today ? ' is-today' : '')}
                  onClick={() => onJour(day)}>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="ha-cal-h-row ha-cal-h-body">
        <div className="ha-cal-h-hours" style={{ height: gridH }}>
          {heures.map(h => (
            <div key={h} className="ha-cal-h-tick" style={{ top: (h - h0) * px }}>
              {String(h).padStart(2, '0')} h
            </div>
          ))}
        </div>
        <div className="ha-cal-h-days" style={{ height: gridH }}>
          {days.map((day, i) => {
            const id = iso(day)
            const we = i >= 5
            const blocks = packTimedDay(horaires, id)
            return (
              <div key={id}
                className={'ha-cal-h-col' + (we ? ' is-we' : '') + (id === today ? ' is-today' : '')}
                onClick={() => onJour(day)}>
                {heures.filter(h => h < h1).map(h => (
                  <div key={h} className="ha-cal-h-line" style={{ top: (h - h0) * px }} />
                ))}
                <div className="ha-cal-h-line" style={{ top: gridH }} />
                {showNow && id === nowIso && (
                  <div className="ha-cal-h-now" style={{ top: nowTop }} />
                )}
                {blocks.map(it => {
                  const cov = couverture(it.ev)
                  const top = Math.max(0, ((it.start - h0 * 60) / 60) * px)
                  const bot = Math.min(gridH, ((it.end - h0 * 60) / 60) * px)
                  if (bot <= 0 || top >= gridH) return null
                  const hgt = Math.max(px * 0.65, bot - top)
                  const w = 100 / it.cols
                  const left = it.col * w
                  const txt = libelleMission({ ev: it.ev, total: 1, j0: 1, j1: 1 })
                  return (
                    <div key={`${it.ev.souhait_id}-${it.ev.date_debut}`}
                      className={'ha-cal-h-ev mission ' + (cov === 'ok' ? 'is-complet' : 'is-incomplet')}
                      style={{ top, height: hgt, left: `calc(${left}% + 2px)`, width: `calc(${w}% - 4px)` }}
                      title={txt}
                      onClick={e => e.stopPropagation()}>
                      {txt}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function FormDispo({ form, setForm, profile, equipe, encoderAutrui, peutRetirer, disposDuJour, missionsDuJour, onPickDispo, onDone }) {
  const set = (k, v) => setForm(s => ({ ...s, [k]: v }))
  const [saving, setSaving] = useState(false)
  const [engagement, setEngagement] = useState(false)
  const edit = !!form.id
  const cible = (equipe || []).find(p => p.id === form.user_id)
    || (form.user_id === profile?.id ? profile : null)
    || form.profiles
  const quals = libelleQualsImplicites(cible?.role, cible?.fiche)
  const jour = form.jour || form.date_debut
  useEffect(() => { setEngagement(false) }, [form.id, form.user_id, form.date_debut])
  function preparer() {
    const uid = encoderAutrui ? (form.user_id || '') : profile?.id
    if (!uid) { alert('Choisissez un volontaire.'); return }
    if (!form.date_debut) { alert('Indiquez la date.'); return }
    setEngagement(true)
  }
  async function save() {
    const uid = encoderAutrui ? (form.user_id || '') : profile?.id
    if (!uid || !form.date_debut) { setEngagement(false); return }
    const debut = form.date_debut
    const fin = form.date_fin && form.date_fin >= form.date_debut ? form.date_fin : form.date_debut
    setSaving(true)
    const payload = {
      user_id: uid,
      date_debut: debut,
      date_fin: fin,
      qualification: '',
      demi_journee: DEMI.some(d => d.v === form.demi_journee) ? form.demi_journee : 'journee_complete',
      commentaire: form.commentaire || null,
    }
    const { error } = edit
      ? await supabase.from('disponibilites').update(payload).eq('id', form.id)
      : await supabase.from('disponibilites').insert(payload)
    setSaving(false)
    if (error) { alert(error.message); setEngagement(false); return }
    onDone()
  }
  async function supprimer() {
    if (!form.id || !peutRetirer) return
    if (!confirm('Retirer cette inscription ? Seuls le N+1 et le N+2 peuvent le faire.')) return
    const { error } = await supabase.from('disponibilites').delete().eq('id', form.id)
    if (error) { alert(error.message); return }
    onDone()
  }
  const titre = engagement
    ? 'Engagement de disponibilité'
    : (edit ? 'Modifier la disponibilité' : (jour ? fmtJourLong(jour) : 'Nouvelle disponibilité'))
  return (
    <Modal title={titre} onClose={onDone} footer={
      engagement ? (
        <>
          <Btn onClick={save} disabled={saving}>{saving ? '…' : 'Je valide l’inscription'}</Btn>
          <Btn kind="soft" onClick={() => setEngagement(false)}>Revenir</Btn>
        </>
      ) : (
        <>
          <Btn onClick={preparer} disabled={saving}>Enregistrer</Btn>
          {edit && peutRetirer && <Btn kind="danger" onClick={supprimer}>Retirer</Btn>}
          <Btn kind="soft" onClick={onDone}>Annuler</Btn>
        </>
      )
    }>
      {engagement ? (
        <div className="ha-dispo-engagement">
          <p>
            En inscrivant une disponibilité pour une date, {encoderAutrui ? 'le volontaire est tenu à sa disponibilité' : 'vous êtes tenu à votre disponibilité'} jusqu’à 2 jours avant la date du souhait, où il y aura une confirmation du souhait.
          </p>
          <p>
            L’ASBL n’est pas responsable si {encoderAutrui ? 'le volontaire prend un congé ou arrange son temps de travail' : 'vous prenez un congé ou arrangez votre temps de travail'} et si le souhait ne se réalise pas.
          </p>
        </div>
      ) : null}
      {!engagement && !edit && (disposDuJour.length > 0 || missionsDuJour.length > 0) && (
        <div style={{ marginBottom: 14 }}>
          {disposDuJour.length > 0 && (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>Déjà encodé ce jour</div>
              <div className="ha-mois-pills" style={{ marginBottom: 10 }}>
                {disposDuJour.map(d => {
                  const mine = d.user_id === profile?.id
                  const p = d.profiles
                  const teinte = teinteCalendrier(p?.role, p?.fiche, d.user_id)
                  const editable = mine || encoderAutrui
                  return (
                    <button key={d.id} type="button" className={'ha-mois-pill dispo-' + teinte}
                      style={{ width: 'auto', marginRight: 4, marginBottom: 4, cursor: editable ? 'pointer' : 'default' }}
                      onClick={() => editable && onPickDispo(d)}>
                      {prenomTag(p, mine)}
                    </button>
                  )
                })}
              </div>
            </>
          )}
          {missionsDuJour.map(m => {
            const manque = manques(m)
            return (
              <div key={m.souhait_id + m.date_debut} style={{ fontSize: 12.5, color: 'var(--text-2)', marginBottom: 4 }}>
                Souhait · {textesMission(m)}
                {manque.length ? ` · ${phraseIlManque(manque)}` : ' · équipage complet'}
              </div>
            )
          })}
        </div>
      )}
      {!engagement && (
      <p style={{ margin:'0 0 10px', fontSize:13, color:'var(--text-muted)' }}>
        {encoderAutrui
          ? 'Choisissez la personne, puis les dates. Le rôle vient de la fiche — rien à choisir ici.'
          : 'Vos jours, de date à date. Le rôle vient de la fiche. Ambulancier(ère) ou infirmier(ère) avec permis et sélection médicale est chauffeur.'}
      </p>
      )}
      {!engagement && encoderAutrui ? (
        <Sel label="Volontaire" value={form.user_id || ''} set={v => setForm(s => ({ ...s, user_id: v }))}
          options={[{ v:'', l:'— Choisir —' }, ...equipe.map(p => ({ v:p.id, l:`${p.prenom} ${p.nom}${p.actif === false ? ' (inactif)' : ''}` }))]} />
      ) : !engagement ? (
        <div style={{ fontSize:13.5, fontWeight:600, color:'var(--text)', margin:'0 0 10px' }}>
          {profile?.prenom} {profile?.nom}
        </div>
      ) : null}
      {!engagement && quals && <div style={{ fontSize:13, color:'var(--text-2)', margin:'0 0 10px' }}>Rôle pour les missions : <strong>{quals}</strong></div>}
      {!engagement && <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
        <F label="Du" type="date" value={form.date_debut} set={v => set('date_debut', v)} required />
        <F label="Au" type="date" value={form.date_fin || form.date_debut} set={v => set('date_fin', v)} />
      </div>}
      {!engagement && <Sel label="Créneau" value={form.demi_journee || 'journee_complete'} set={v => set('demi_journee', v)} options={DEMI} />}
      {!engagement && <F label="Commentaire (optionnel)" value={form.commentaire} set={v => set('commentaire', v)} />}
    </Modal>
  )
}
