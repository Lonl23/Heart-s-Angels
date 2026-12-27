import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Card, Btn, Loading, Flash, Pill, fmtAdresse, texteGps, LiensGps } from '@/components/ui'
import { STATUTS, stInfo } from './statuts'
import { pajPositions } from './pajTracking'
import CarteOps from './CarteOps'
import {
  PARCOURS_TERRAIN,
  etapeDuVecteur,
  lblEtapeTerrain,
  heureEtapeVecteur,
  equipePluri,
  nomPluri,
  lblRolePluri,
  telGardePluri,
  personnePluriRemplie,
} from './missionSchema'
import { adressePecMission, arretsVehicule } from './trajetTerrain'

const STATUTS_EN_COURS = ['pret', 'en_cours', 'terminee_terrain']
const GEOCODE_CACHE = new Map()

function fmtHeure(iso) {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleString('fr-BE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function recentIso(iso, minutes = 20) {
  if (!iso) return false
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return false
  return Date.now() - t < minutes * 60 * 1000
}

async function geocodeAdresse(texte) {
  const q = String(texte || '').trim()
  if (!q) return null
  if (GEOCODE_CACHE.has(q)) return GEOCODE_CACHE.get(q)
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
    })
    const rows = await res.json().catch(() => [])
    const hit = Array.isArray(rows) && rows[0]
    const coords = hit
      ? { lat: Number(hit.lat), lng: Number(hit.lon) }
      : null
    if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
      GEOCODE_CACHE.set(q, coords)
      return coords
    }
  } catch {
    /* ignore network */
  }
  GEOCODE_CACHE.set(q, null)
  return null
}

function pointsTrajet(mission) {
  const out = []
  const baseTxt = texteGps(mission?.base_adresse)
  if (baseTxt) out.push({ key: 'base', label: mission?.base_nom || 'Base', text: baseTxt, adresse: mission.base_adresse })
  const pec = adressePecMission(mission)
  const pecTxt = texteGps(pec)
  if (pecTxt) out.push({ key: 'pec', label: 'Prise en charge', text: pecTxt, adresse: pec })
  for (const stop of arretsVehicule(mission)) {
    const t = texteGps(stop.adresse)
    if (!t) continue
    out.push({ key: stop.key || stop.nom, label: stop.nom || 'Destination', text: t, adresse: stop.adresse })
  }
  return out
}

function timelineVecteur(mission, vecteur) {
  const vid = vecteur?.id
  const etape = etapeDuVecteur(mission, vid, mission?.vecteur_statuts?.[vid])
  const rows = []
  if (mission?.demarre_le) {
    rows.push({ id: 'demarre', label: 'Mission démarrée', at: mission.demarre_le, courant: false })
  }
  for (const e of PARCOURS_TERRAIN) {
    const at = heureEtapeVecteur(mission, vid, e.id)
    if (!at && e.id !== etape) continue
    rows.push({
      id: e.id,
      label: e.l,
      at: at || null,
      courant: e.id === etape && mission?.vecteur_statuts?.[vid] !== 'terminee_terrain',
    })
  }
  const cloture = mission?.vecteur_clotures?.[vid] || (mission?.vecteur_statuts?.[vid] === 'terminee_terrain' ? mission?.cloture_le : null)
  if (cloture) rows.push({ id: 'cloture', label: 'Terminée terrain', at: cloture, courant: false })
  return { etape, labelEtape: lblEtapeTerrain(etape, mission?.vecteur_statuts?.[vid], mission), rows }
}

function comLive(mission, darAt) {
  const pluri = equipePluri(mission).filter(personnePluriRemplie)
  const garde = pluri.find(r => r.de_garde)
  const admin = pluri.find(r => r.admin_privilegie)
  const items = []
  if (garde && telGardePluri(garde)) {
    items.push({
      kind: 'garde',
      live: true,
      titre: `Garde joignable — ${lblRolePluri(garde.role) || 'Médical'}`,
      detail: [nomPluri(garde), telGardePluri(garde)].filter(Boolean).join(' · '),
      tel: telGardePluri(garde),
    })
  } else if (garde) {
    items.push({
      kind: 'garde',
      live: false,
      titre: 'Garde désignée sans numéro',
      detail: nomPluri(garde) || lblRolePluri(garde.role),
    })
  }
  if (admin) {
    items.push({
      kind: 'admin',
      live: false,
      titre: 'Contact administratif privilégié',
      detail: [nomPluri(admin), admin.tel].filter(Boolean).join(' · '),
      tel: admin.tel || null,
    })
  }
  if (recentIso(darAt, 20)) {
    items.push({
      kind: 'dar',
      live: true,
      titre: 'Échanges médicaux en direct (DAR)',
      detail: `Dernière activité ${fmtHeure(darAt)} — contenu non affiché ici.`,
    })
  }
  const surTerrain = (mission?.vecteurs || []).some(v => {
    const st = mission?.vecteur_statuts?.[v.id]
    const et = etapeDuVecteur(mission, v.id, st)
    return st === 'en_cours' || (et && et !== 'a_la_base' && et !== 'base_rentre')
  })
  if (surTerrain && !items.some(i => i.kind === 'dar')) {
    items.push({
      kind: 'terrain',
      live: mission?.statut === 'en_cours',
      titre: mission?.statut === 'en_cours' ? 'Équipage sur le terrain' : 'Vecteur engagé',
      detail: 'Pas d’indicateur d’échange médical live pour l’instant.',
    })
  }
  if (!items.length) {
    items.push({
      kind: 'none',
      live: false,
      titre: 'Aucune communication live détectée',
      detail: 'Pas de garde joignable ni d’activité DAR récente.',
    })
  }
  return items
}

/** Vue ops staff : souhaits en cours, sans dossier médical patient. */
export default function SuiviEnCours() {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState(null)
  const [selId, setSelId] = useState(null)
  const [trackByPlaque, setTrackByPlaque] = useState({})
  const [darBySouhait, setDarBySouhait] = useState({})
  const [geoPoints, setGeoPoints] = useState([])
  const [pajErr, setPajErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const rowsRef = useRef([])

  const selected = useMemo(() => (rows || []).find(s => s.id === selId) || null, [rows, selId])

  async function loadTracking(souhaits) {
    const plaques = []
    for (const s of souhaits || []) {
      for (const v of (s.mission?.vecteurs || [])) {
        if (v.plaque) plaques.push(v.plaque)
      }
    }
    if (!plaques.length) { setTrackByPlaque({}); return }
    try {
      const data = await pajPositions([...new Set(plaques)])
      const map = {}
      for (const t of data.trackers || []) {
        if (t.plaque) map[String(t.plaque).toUpperCase()] = t
      }
      setTrackByPlaque(map)
      setPajErr(null)
    } catch (e) {
      setPajErr({ code: e.code, message: e.message || 'Tracking PAJ indisponible.' })
    }
  }

  async function loadDarFlags(ids) {
    if (!ids?.length) { setDarBySouhait({}); return }
    try {
      const since = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString()
      const [a, b] = await Promise.all([
        supabase.from('souhait_dar').select('souhait_id, created_at').in('souhait_id', ids).gte('created_at', since).order('created_at', { ascending: false }).limit(80),
        supabase.from('souhait_dar_cibles').select('souhait_id, updated_at, created_at').in('souhait_id', ids).order('updated_at', { ascending: false }).limit(80),
      ])
      const map = {}
      for (const row of (a.data || [])) {
        const prev = map[row.souhait_id]
        if (!prev || new Date(row.created_at) > new Date(prev)) map[row.souhait_id] = row.created_at
      }
      for (const row of (b.data || [])) {
        const at = row.updated_at || row.created_at
        const prev = map[row.souhait_id]
        if (!prev || new Date(at) > new Date(prev)) map[row.souhait_id] = at
      }
      setDarBySouhait(map)
    } catch {
      setDarBySouhait({})
    }
  }

  async function load() {
    setBusy(true)
    setErr(null)
    const { data, error } = await supabase.from('souhaits')
      .select('id, statut, beneficiaire_prenom, beneficiaire_nom, date_souhaitee, date_fin, mission, fictif, updated_at')
      .in('statut', STATUTS_EN_COURS)
      .order('date_souhaitee', { ascending: true })
    setBusy(false)
    if (error) { setErr(error.message); setRows([]); return }
    const list = (data || []).filter(s => !s.fictif && !s.mission?.demo_cle)
    setRows(list)
    rowsRef.current = list
    if (selId && !list.some(s => s.id === selId)) setSelId(null)
    loadTracking(list)
    loadDarFlags(list.map(s => s.id))
  }

  useEffect(() => {
    load()
    const full = setInterval(load, 30000)
    const live = setInterval(() => { loadTracking(rowsRef.current) }, 8000)
    return () => { clearInterval(full); clearInterval(live) }
  }, [])

  useEffect(() => {
    let cancel = false
    ;(async () => {
      if (!selected?.mission) { setGeoPoints([]); return }
      const pts = pointsTrajet(selected.mission)
      const geo = []
      for (const p of pts) {
        const c = await geocodeAdresse(p.text)
        if (cancel) return
        if (c) geo.push({ ...p, ...c })
        await new Promise(r => setTimeout(r, 350))
      }
      if (!cancel) setGeoPoints(geo)
    })()
    return () => { cancel = true }
  }, [selected?.id, selected?.mission?.base_adresse, selected?.mission?.pec_adresse, selected?.mission?.dest_adresse])

  if (rows == null) return <div style={{ padding: 16 }}><Loading /></div>
  if (err) return <div style={{ padding: 16 }}><Flash kind="err">{err}</Flash></div>

  if (selected) {
    return (
      <DetailEnCours
        s={selected}
        trackByPlaque={trackByPlaque}
        pajErr={pajErr}
        darAt={darBySouhait[selected.id]}
        geoPoints={geoPoints}
        busy={busy}
        onBack={() => setSelId(null)}
        onRefresh={load}
      />
    )
  }

  return (
    <div className="ha-page-scroll" style={{ padding: '8px 0 40px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)', flex: 1 }}>
          Vue staff des souhaits prêts ou en cours : position, vitesse, adresses et communications live.
          Aucune information médicale patient n’est affichée ici.
          {busy ? ' · Actualisation…' : ''}
        </p>
        <Btn kind="soft" onClick={load} disabled={busy}>Actualiser</Btn>
      </div>
      {pajErr?.code === 'no_paj_config' && (
        <Flash kind="warn">Tracking PAJ non configuré (Vault). Les autres infos ops restent visibles.</Flash>
      )}
      {rows.length === 0 ? (
        <Card>
          <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>Aucun souhait en cours pour le moment.</div>
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map(s => {
            const st = stInfo(s.statut)
            const nom = [s.beneficiaire_prenom, s.beneficiaire_nom].filter(Boolean).join(' ') || 'Souhait'
            const vecteurs = Array.isArray(s.mission?.vecteurs) ? s.mission.vecteurs : []
            const live = comLive(s.mission, darBySouhait[s.id]).some(c => c.live)
            const plaques = vecteurs.map(v => v.plaque).filter(Boolean)
            const vitesses = plaques.map(p => trackByPlaque[String(p).toUpperCase()]?.speed).filter(v => v != null && v !== '')
            return (
              <Card
                key={s.id}
                clickable
                onClick={() => setSelId(s.id)}
                style={{ padding: '14px 16px', cursor: 'pointer' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 750, color: 'var(--heading)', fontSize: '1.05rem' }}>{nom}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 3 }}>
                      {s.date_souhaitee
                        ? new Date(String(s.date_souhaitee).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-BE')
                        : 'Date à préciser'}
                      {plaques.length ? ` · ${plaques.join(', ')}` : ' · sans plaque'}
                      {vitesses.length ? ` · ${vitesses[0]} km/h` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {live && <Pill color="#0E4A5A" bg="rgba(27,176,206,.18)">Com live</Pill>}
                    <Pill color={st.c} bg={st.bg}>{st.l || STATUTS[s.statut]?.l || s.statut}</Pill>
                  </div>
                </div>
                {vecteurs.map((v, i) => {
                  const et = etapeDuVecteur(s.mission, v.id, s.mission?.vecteur_statuts?.[v.id])
                  return (
                    <div key={v.id || i} style={{ marginTop: 8, fontSize: 13, color: 'var(--text-2)' }}>
                      {(v.nom || `Vecteur ${i + 1}`)}
                      {v.plaque ? ` · ${v.plaque}` : ''}
                      {' · '}
                      {lblEtapeTerrain(et, s.mission?.vecteur_statuts?.[v.id], s.mission)}
                    </div>
                  )
                })}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function DetailEnCours({ s, trackByPlaque, pajErr, darAt, geoPoints, busy, onBack, onRefresh }) {
  const mission = s.mission || {}
  const st = stInfo(s.statut)
  const nom = [s.beneficiaire_prenom, s.beneficiaire_nom].filter(Boolean).join(' ') || 'Souhait'
  const vecteurs = Array.isArray(mission.vecteurs) ? mission.vecteurs : []
  const trajet = pointsTrajet(mission)
  const coms = comLive(mission, darAt)

  const vehicleLive = (() => {
    for (const v of vecteurs) {
      if (!v.plaque) continue
      const t = trackByPlaque[String(v.plaque).toUpperCase()]
      if (t?.lat != null && t?.lng != null) {
        return {
          lat: t.lat,
          lng: t.lng,
          speed: t.speed,
          label: [v.nom || v.plaque, t.name].filter(Boolean).join(' · '),
          plaque: v.plaque,
          id: v.plaque,
          battery: t.battery,
          direction: t.direction,
          at: t.at,
          maps: t.maps,
          trace: t.trace || [],
        }
      }
    }
    return null
  })()

  const dirUrl = (() => {
    const parts = trajet.map(p => p.text).filter(Boolean)
    if (parts.length < 2) return parts[0]
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts[0])}`
      : null
    return `https://www.google.com/maps/dir/${parts.map(encodeURIComponent).join('/')}`
  })()

  return (
    <div className="ha-page-scroll" style={{ padding: '8px 0 40px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <Btn kind="soft" onClick={onBack}>‹ Liste en cours</Btn>
        <Btn kind="soft" onClick={onRefresh} disabled={busy}>Actualiser</Btn>
      </div>

      <Card style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontWeight: 750, color: 'var(--heading)', fontSize: '1.15rem' }}>{nom}</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 3 }}>
              Vue opérationnelle — sans dossier médical
            </div>
          </div>
          <Pill color={st.c} bg={st.bg}>{st.l || s.statut}</Pill>
        </div>
      </Card>

      <Card style={{ marginBottom: 12 }}>
        <Section>Position &amp; vitesse</Section>
        {pajErr?.code === 'no_paj_config' && (
          <Flash kind="warn">Compte PAJ GPS non configuré — vitesse / GPS live indisponibles.</Flash>
        )}
        {vecteurs.length === 0 && (
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>Aucun vecteur encodé.</div>
        )}
        {vecteurs.map((v, i) => {
          const live = v.plaque ? trackByPlaque[String(v.plaque).toUpperCase()] : null
          const tl = timelineVecteur(mission, v)
          return (
            <div key={v.id || i} style={{ marginTop: i ? 14 : 0, paddingTop: i ? 12 : 0, borderTop: i ? '1px solid var(--border)' : 'none' }}>
              <div style={{ fontWeight: 650, color: 'var(--heading)' }}>
                {v.nom || `Vecteur ${i + 1}`}{v.plaque ? ` · ${v.plaque}` : ''}
              </div>
              <div style={{ fontSize: 13.5, color: 'var(--text-2)', marginTop: 4 }}>
                Étape : {tl.labelEtape}
                {live?.speed != null && live?.speed !== '' ? ` · ${live.speed} km/h` : ' · vitesse —'}
                {live?.battery != null ? ` · batterie ${live.battery} %` : ''}
              </div>
              {(live?.lat != null && live?.lng != null) && (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  GPS {Number(live.lat).toFixed(5)}, {Number(live.lng).toFixed(5)}
                  {live.at ? ` · maj ${fmtHeure(live.at)}` : ''}
                </div>
              )}
              {!live && v.plaque && pajErr && pajErr.code !== 'no_paj_config' && (
                <div style={{ fontSize: 12.5, color: '#A32D2D', marginTop: 4 }}>{pajErr.message}</div>
              )}
              {!live && !v.plaque && (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>Pas de plaque — liez un tracker dans Flotte.</div>
              )}
            </div>
          )
        })}
      </Card>

      <Card style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <Section style={{ margin: 0 }}>Carte</Section>
          {dirUrl && (
            <a href={dirUrl} target="_blank" rel="noopener noreferrer" className="ha-gps-btn">Trajet complet</a>
          )}
        </div>
        <CarteOps vehicle={vehicleLive} points={geoPoints} follow />
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {trajet.length === 0 && (
            <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>Aucune adresse de trajet encodée.</div>
          )}
          {trajet.map(p => (
            <div key={p.key} style={{ fontSize: 13.5 }}>
              <strong style={{ color: 'var(--heading)' }}>{p.label}</strong>
              <div style={{ color: 'var(--text-2)' }}>{fmtAdresse(p.adresse) || p.text}</div>
              <LiensGps adresse={p.adresse} />
            </div>
          ))}
        </div>
      </Card>

      <Card style={{ marginBottom: 12 }}>
        <Section>Horaires des étapes</Section>
        {vecteurs.map((v, i) => {
          const tl = timelineVecteur(mission, v)
          return (
            <div key={v.id || i} style={{ marginTop: i ? 12 : 0 }}>
              <div style={{ fontWeight: 650, marginBottom: 6, color: 'var(--heading)' }}>
                {v.nom || `Vecteur ${i + 1}`}
              </div>
              {tl.rows.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Pas encore d’horaire terrain.</div>
              ) : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {tl.rows.map(r => (
                    <li
                      key={r.id}
                      style={{
                        display: 'flex', justifyContent: 'space-between', gap: 10,
                        padding: '7px 0', borderBottom: '1px solid var(--border)',
                        fontSize: 13.5,
                        fontWeight: r.courant ? 700 : 400,
                        color: r.courant ? 'var(--heading)' : 'var(--text-2)',
                      }}
                    >
                      <span>{r.label}{r.courant ? ' · en cours' : ''}</span>
                      <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{fmtHeure(r.at) || '—'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </Card>

      <Card>
        <Section>Communications</Section>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {coms.map((c, i) => (
            <div
              key={`${c.kind}-${i}`}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: `1px solid ${c.live ? 'rgba(27,176,206,.45)' : 'var(--border)'}`,
                background: c.live ? 'rgba(27,176,206,.08)' : 'var(--surface)',
              }}
            >
              <div style={{ fontWeight: 650, color: 'var(--heading)' }}>
                {c.live ? 'Live · ' : ''}{c.titre}
              </div>
              {c.detail && <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 3 }}>{c.detail}</div>}
              {c.tel && (
                <a href={`tel:${String(c.tel).replace(/\s/g, '')}`} className="ha-gps-btn" style={{ marginTop: 8, display: 'inline-flex' }}>
                  Appeler {c.tel}
                </a>
              )}
            </div>
          ))}
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '12px 0 0', lineHeight: 1.4 }}>
          Les notes DAR, traitements et informations cliniques du patient ne sont pas accessibles depuis cet onglet.
        </p>
      </Card>
    </div>
  )
}

function Section({ children, style }) {
  return (
    <div style={{ fontWeight: 750, color: 'var(--heading)', fontSize: 15, marginBottom: 8, ...style }}>
      {children}
    </div>
  )
}
