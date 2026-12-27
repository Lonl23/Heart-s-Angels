import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Card, Btn, Loading, Flash, Pill } from '@/components/ui'
import { STATUTS, stInfo } from './statuts'
import { pajPositions } from './pajTracking'
import CarteOps from './CarteOps'

const STATUTS_SUIVI = ['pret', 'en_cours', 'terminee_terrain']

function fmtKm(v) {
  if (v == null || v === '') return '—'
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) ? String(n) : String(v)
}

function fmtEssence(v) {
  if (v == null || v === '') return '—'
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) ? `${n} %` : String(v)
}

function TrackerBloc({ v, live, pajErr }) {
  const t = live || v?.tracker || {}
  const id = t.device_id || t.id || v?.tracker_id || v?.paj_device_id || ''
  const vitesse = t.speed ?? t.vitesse_kmh ?? v?.tracker_vitesse
  const lat = t.lat ?? v?.tracker_lat ?? v?.paj_last_lat
  const lng = t.lng ?? v?.tracker_lng ?? v?.paj_last_lng
  const maj = t.at || t.maj_at || v?.tracker_maj_at || v?.paj_last_at
  const batterie = t.battery ?? v?.paj_last_battery
  const maps = t.maps || ((lat != null && lng != null) ? `https://www.google.com/maps?q=${lat},${lng}` : null)

  if (pajErr?.code === 'no_paj_config') {
    return (
      <div style={{ fontSize: 12.5, color: '#BA7517', marginTop: 6 }}>
        Tracking PAJ : compte non configuré (Vault ha_paj_email / ha_paj_password).
      </div>
    )
  }
  if (!id && vitesse == null && lat == null) {
    return (
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6 }}>
        Tracker PAJ : liez le boîtier à la plaque dans Flotte pour afficher vitesse et position.
      </div>
    )
  }
  return (
    <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 6 }}>
      <div>
        <strong>PAJ GPS</strong>
        {t.name || v?.paj_device_name ? ` · ${t.name || v.paj_device_name}` : ''}
        {id ? ` · #${id}` : ''}
      </div>
      <div>
        Vitesse : {vitesse == null || vitesse === '' ? '—' : `${vitesse} km/h`}
        {batterie != null ? ` · Batterie ${batterie} %` : ''}
        {(lat != null && lng != null) ? ` · ${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}` : ''}
      </div>
      {maj && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Maj : {new Date(maj).toLocaleString('fr-BE')}</div>}
      {maps && (
        <a href={maps} target="_blank" rel="noopener noreferrer" className="ha-gps-btn" style={{ marginTop: 6, display: 'inline-flex' }}>
          Voir sur la carte
        </a>
      )}
      {pajErr && pajErr.code !== 'no_paj_config' && (
        <div style={{ fontSize: 12, color: '#A32D2D', marginTop: 4 }}>{pajErr.message}</div>
      )}
    </div>
  )
}

export default function SuiviTerrain() {
  const nav = useNavigate()
  const [rows, setRows] = useState(null)
  const [parc, setParc] = useState(null)
  const [err, setErr] = useState(null)
  const [trackByPlaque, setTrackByPlaque] = useState({})
  const [pajErr, setPajErr] = useState(null)
  const [pajBusy, setPajBusy] = useState(false)
  const plaquesRef = useRef([])
  const hasTrackRef = useRef(false)

  async function loadTracking(plaques) {
    const list = [...new Set((plaques || []).filter(Boolean))]
    plaquesRef.current = list
    if (!list.length) { setTrackByPlaque({}); hasTrackRef.current = false; return }
    if (!hasTrackRef.current) setPajBusy(true)
    try {
      const data = await pajPositions(list)
      const map = {}
      for (const t of data.trackers || []) {
        if (t.plaque) map[String(t.plaque).toUpperCase()] = t
      }
      setTrackByPlaque(map)
      hasTrackRef.current = Object.keys(map).length > 0
      setPajErr(null)
    } catch (e) {
      setPajErr({ code: e.code, message: e.message || 'Tracking PAJ indisponible.' })
    } finally {
      setPajBusy(false)
    }
  }

  async function load() {
    setErr(null)
    const [souhaitsRes, parcRes] = await Promise.all([
      supabase.from('souhaits')
        .select('id, statut, beneficiaire_prenom, beneficiaire_nom, date_souhaitee, date_fin, mission, fictif')
        .in('statut', STATUTS_SUIVI)
        .order('date_souhaitee', { ascending: true }),
      supabase.from('plaques_vehicules')
        .select('id,plaque,libelle,actif,paj_device_id,paj_device_name,paj_last_lat,paj_last_lng,paj_last_speed,paj_last_at,paj_last_battery')
        .not('paj_device_id', 'is', null)
        .order('plaque'),
    ])
    if (souhaitsRes.error) { setErr(souhaitsRes.error.message); setRows([]); return }
    const list = (souhaitsRes.data || []).filter(s => !s.fictif && !s.mission?.demo_cle)
    setRows(list)
    setParc(parcRes.error ? [] : (parcRes.data || []))

    const plaques = []
    for (const s of list) {
      for (const v of (s.mission?.vecteurs || [])) {
        if (v.plaque) plaques.push(v.plaque)
      }
    }
    for (const v of (parcRes.data || [])) {
      if (v.plaque) plaques.push(v.plaque)
    }
    loadTracking(plaques)
  }

  useEffect(() => {
    load()
    const full = setInterval(load, 30000)
    const live = setInterval(() => { loadTracking(plaquesRef.current) }, 8000)
    return () => { clearInterval(full); clearInterval(live) }
  }, [])

  const parcLie = parc || []
  const carteVehicules = useMemo(() => parcLie.map(v => {
    const live = v.plaque ? trackByPlaque[String(v.plaque).toUpperCase()] : null
    const lat = live?.lat ?? v.paj_last_lat
    const lng = live?.lng ?? v.paj_last_lng
    return {
      id: v.plaque,
      plaque: v.plaque,
      lat,
      lng,
      speed: live?.speed ?? v.paj_last_speed,
      battery: live?.battery ?? v.paj_last_battery,
      direction: live?.direction,
      at: live?.at || v.paj_last_at,
      label: [v.plaque, v.libelle || live?.name || v.paj_device_name].filter(Boolean).join(' · '),
      trace: live?.trace || [],
    }
  }).filter(v => Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng))), [parcLie, trackByPlaque])

  if (rows == null) return <div style={{ padding: 16 }}><Loading /></div>
  if (err) return <div style={{ padding: 16 }}><Flash kind="err">{err}</Flash></div>

  return (
    <div className="ha-page-scroll" style={{ padding: '8px 0 40px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)', flex: 1 }}>
          Carte live des véhicules liés, puis kilométrages / carburant des souhaits prêts ou en cours.
          {pajBusy ? ' · Actualisation tracker…' : ' · Position actualisée toutes les 8 secondes'}
        </p>
        <Btn kind="soft" onClick={load} disabled={pajBusy}>Actualiser</Btn>
      </div>

      <Card style={{ marginBottom: 14, borderColor: 'rgba(27,176,206,.45)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontWeight: 750, color: 'var(--heading)', fontSize: '1.05rem' }}>Parc trackers PAJ GPS</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
              Véhicules avec un boîtier lié dans Flotte.
            </div>
          </div>
          <Link to="/app/flotte"><Btn kind="soft">Ouvrir la flotte ›</Btn></Link>
        </div>
        {pajErr?.code === 'no_paj_config' && (
          <Flash kind="warn">
            Compte PAJ GPS à configurer (Vault ha_paj_email + ha_paj_password). Les liens boîtier ↔ plaque restent visibles ci-dessous.
          </Flash>
        )}
        {pajErr && pajErr.code !== 'no_paj_config' && (
          <Flash kind="err">{pajErr.message}</Flash>
        )}
        {parc === null ? <Loading /> : parcLie.length === 0 ? (
          <div style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 10 }}>
            Aucun boîtier lié pour l’instant. Allez dans <strong>Flotte</strong>, ouvrez un véhicule, section <strong>Tracking PAJ GPS</strong>.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
            {carteVehicules.length > 0 ? (
              <div>
                <CarteOps
                  vehicles={carteVehicules}
                  tall
                  follow
                  ariaLabel="Carte live des véhicules suivis"
                />
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6 }}>
                  Trait bleu : trajet du jour. Point orange : véhicule à l’arrêt. Point bleu : véhicule en mouvement.
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                Position GPS pas encore reçue pour les boîtiers liés.
              </div>
            )}
            {parcLie.map(v => (
              <div key={v.id} style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600, color: 'var(--heading)' }}>
                  {v.plaque}{v.libelle ? ` · ${v.libelle}` : ''}
                  {v.actif === false ? ' · inactif' : ''}
                </div>
                <TrackerBloc
                  v={v}
                  live={v.plaque ? trackByPlaque[String(v.plaque).toUpperCase()] : null}
                  pajErr={pajErr?.code === 'no_paj_config' ? null : pajErr}
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      <div style={{ fontWeight: 700, color: 'var(--heading)', margin: '8px 0 10px' }}>Souhaits sur le terrain</div>
      {rows.length === 0 && (
        <Card>
          <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>Aucun souhait prêt ou en cours pour le moment.</div>
        </Card>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {rows.map(s => {
          const st = stInfo(s.statut)
          const vecteurs = Array.isArray(s.mission?.vecteurs) ? s.mission.vecteurs : []
          const nom = [s.beneficiaire_prenom, s.beneficiaire_nom].filter(Boolean).join(' ') || 'Souhait'
          return (
            <Card key={s.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--heading)', fontSize: '1.05rem' }}>{nom}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                    {s.date_souhaitee
                      ? new Date(String(s.date_souhaitee).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-BE')
                      : 'Date à préciser'}
                    {s.date_fin && s.date_fin !== s.date_souhaitee
                      ? ` → ${new Date(String(s.date_fin).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-BE')}`
                      : ''}
                  </div>
                </div>
                <Pill color={st.c} bg={st.bg}>{st.l || STATUTS[s.statut]?.l || s.statut}</Pill>
              </div>
              {vecteurs.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 10 }}>Aucun vecteur encodé.</div>
              ) : vecteurs.map((v, i) => (
                <div key={v.id || i} style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 600, color: 'var(--heading)' }}>
                    {v.nom || `Vecteur ${i + 1}`}{v.plaque ? ` · ${v.plaque}` : ''}{v.type_transport ? ` · ${v.type_transport}` : ''}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 8, fontSize: 13.5 }}>
                    <div><span style={{ color: 'var(--text-muted)' }}>KM début</span><div style={{ fontWeight: 700 }}>{fmtKm(v.kms_depart)}</div></div>
                    <div><span style={{ color: 'var(--text-muted)' }}>KM fin</span><div style={{ fontWeight: 700 }}>{fmtKm(v.kms_retour)}</div></div>
                    <div><span style={{ color: 'var(--text-muted)' }}>Carburant départ</span><div style={{ fontWeight: 700 }}>{fmtEssence(v.essence_pct)}</div></div>
                  </div>
                  <TrackerBloc
                    v={v}
                    live={v.plaque ? trackByPlaque[String(v.plaque).toUpperCase()] : null}
                    pajErr={pajErr}
                  />
                </div>
              ))}
              <div style={{ marginTop: 12 }}>
                <Btn kind="soft" onClick={() => nav(`/app/souhaits/${s.id}/preparer`)}>Ouvrir</Btn>
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
