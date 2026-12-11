/** Copie légère de MesMissions — importe stInfo depuis statuts (pas Souhaits.jsx). */
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Page, Card, Empty, Loading, Pill, PillFictif, LiensGps } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { stInfo } from '@/modules/souhaits/statuts'
import { lblStatutBase, lblEtapeTerrain } from '@/modules/souhaits/missionSchema'
import { lblRoleMission } from '@/modules/fiche/ficheSchema'
import { fmtDatesSouhait } from '@/modules/souhaits/datesSouhait'
import MenuMission from '@/modules/souhaits/MenuMission'

const FILTRES = [
  { v: 'a_faire', l: 'À faire' },
  { v: 'en_cours', l: 'En cours' },
]

function missionTerminee(m) {
  if (m.fictif) return m.statut === 'non_realise' || m.statut === 'annule' || m.statut === 'demande_info_externe'
  return m.statut === 'realise' || m.statut === 'non_realise' || m.statut === 'annule' || m.statut === 'demande_info_externe'
}

export default function MesMissionsDemo() {
  const { session, estMedical } = useAuth()
  const nav = useNavigate()
  const { id } = useParams()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [filtre, setFiltre] = useState('a_faire')
  const [err, setErr] = useState(null)

  useEffect(() => { if (!id) load() }, [session?.user?.id, id])

  async function load() {
    setLoading(true)
    setErr(null)
    const [{ data, error }, { data: sessions }] = await Promise.all([
      supabase.rpc('mes_affectations'),
      supabase.rpc('mes_sessions_formation'),
    ])
    if (error) setErr(error.message)
    const parFormation = new Map((sessions || []).map(s => [s.souhait_id, s]))
    setItems((data || []).map(m => {
      if (!m.fictif) return m
      const sess = parFormation.get(m.souhait_id)
      if (!sess) return { ...m, statut: 'pret', etape_vehicule: 'a_la_base' }
      return { ...m, statut: sess.statut || 'pret', etape_vehicule: sess.etape || 'a_la_base' }
    }))
    setLoading(false)
  }

  if (id) return <MenuMission souhaitId={id} onBack={() => nav('/app/missions')} />

  const aRealiser = items.filter(m => !missionTerminee(m))
  const visible = aRealiser.filter(m => {
    const terrain = m.statut === 'en_cours' || m.statut === 'terminee_terrain'
    if (filtre === 'en_cours') return terrain
    return !terrain
  })
  const nbCours = aRealiser.filter(m => m.statut === 'en_cours').length

  return (
    <Page title="Mes souhaits" subtitle="Vos missions affectées, et le souhait de formation (fictif) pour vous faire la main — sans équipage à poser.">
      {err && <div style={{ color: '#A32D2D', fontSize: 13, marginBottom: 10 }}>{err}</div>}
      <div className="ha-tabs" style={{ marginBottom: 16 }}>
        {FILTRES.map(f => (
          <button key={f.v} type="button" className={'ha-tab' + (filtre === f.v ? ' is-on' : '')} onClick={() => setFiltre(f.v)}>
            {f.l}{f.v === 'en_cours' && nbCours > 0 && <span className="ha-tab-badge">{nbCours}</span>}
          </button>
        ))}
      </div>
      {loading ? <Loading />
        : aRealiser.length === 0 ? <Empty title="Aucune mission à réaliser" hint="Quand la coordination vous affectera à un souhait, il apparaîtra ici. Le souhait de formation fictif y est aussi, sans équipage à poser : chacun peut le rejouer autant de fois qu’il veut." />
        : visible.length === 0 ? <Empty title="Rien dans cet onglet" hint={filtre === 'en_cours' ? 'Aucune mission en cours. Celles à faire sont dans l’autre onglet.' : 'Les missions en cours sont dans l’onglet En cours.'} />
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {visible.map(m => {
              const st = stInfo(m.statut)
              return (
                <Card key={m.souhait_id} clickable onClick={() => nav(`/app/missions/${m.souhait_id}`)} style={{ padding: '16px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text)' }}>
                        {m.beneficiaire_prenom || 'Mission'}
                      </div>
                      {m.description && (
                        <div style={{ fontSize: 14, color: 'var(--text-2)', marginTop: 4, lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{m.description}</div>
                      )}
                      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>
                        {fmtDatesSouhait(m)}
                        {m.lieu ? ` · ${m.lieu}` : ''}
                        {m.vehicule ? ` · ${m.vehicule}` : ''}
                        {m.role_mission ? ` · ${lblRoleMission(m.role_mission) || m.role_mission}` : ''}
                        {lblStatutBase(m.statut_base) ? ` · ${lblStatutBase(m.statut_base)}` : ''}
                        {m.etape_vehicule ? ` · ${lblEtapeTerrain(m.etape_vehicule, m.statut === 'realise' ? 'realise' : null)}` : ''}
                      </div>
                      {estMedical() && m.medecin_tel && (
                        <div style={{ fontSize: 13.5, marginTop: 8 }} onClick={e => e.stopPropagation()}>
                          <a href={`tel:${String(m.medecin_tel).replace(/\s/g, '')}`} style={{ color: '#A32D2D', fontWeight: 700, textDecoration: 'none' }}>📞 Médecin {m.medecin_tel}</a>
                          {m.medecin_nom && <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}> · {m.medecin_nom}</span>}
                        </div>
                      )}
                      {m.tel_a_appeler && (
                        <div style={{ fontSize: 13.5, marginTop: 8 }} onClick={e => e.stopPropagation()}>
                          <a href={`tel:${String(m.tel_a_appeler).replace(/\s/g, '')}`} style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>📞 {m.tel_a_appeler}</a>
                          {m.tel_a_appeler_libelle && <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}> · {m.tel_a_appeler_libelle}</span>}
                        </div>
                      )}
                      {m.lieu && (
                        <div style={{ marginTop: 8 }} onClick={e => e.stopPropagation()}>
                          <LiensGps texte={m.lieu} />
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                      {m.fictif && <PillFictif />}
                      <Pill color={st.c} bg={st.bg}>{st.l}</Pill>
                    </div>
                  </div>
                  <div style={{ marginTop: 10, fontSize: 13.5, fontWeight: 600, color: 'var(--accent)' }}>
                    {m.fictif && m.statut === 'terminee_terrain' ? 'Rejouer ›' : m.statut === 'en_cours' || m.statut === 'terminee_terrain' ? 'Continuer ›' : 'Ouvrir ›'}
                  </div>
                </Card>
              )
            })}
          </div>
        )}
    </Page>
  )
}
