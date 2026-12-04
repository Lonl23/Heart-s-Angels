import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Flash, Loading } from '@/components/ui'
import { chargerConnectes, libelleHote } from '@/lib/presence'

function fmtIlYA(secondes) {
  const s = Number(secondes) || 0
  if (s < 15) return 'à l’instant'
  if (s < 60) return `il y a ${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `il y a ${m} min`
  return `il y a ${Math.floor(m / 60)} h`
}

function nomAffiche(row) {
  const p = [row.prenom, row.nom].filter(Boolean).join(' ').trim()
  return p || 'Compte sans nom'
}

export default function Connectes() {
  const { peutGererHelpdesk } = useAuth()
  const [rows, setRows] = useState([])
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  const rafraichir = useCallback(async () => {
    const r = await chargerConnectes(150)
    if (!r.ok) {
      setErr(r.error)
      setLoading(false)
      return
    }
    setErr(null)
    setRows(r.rows)
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!peutGererHelpdesk()) return undefined
    rafraichir()
    const id = window.setInterval(() => {
      setTick(n => n + 1)
      rafraichir()
    }, 20_000)
    const channel = supabase
      .channel('it-presence')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_presence' },
        () => { rafraichir() },
      )
      .subscribe()
    return () => {
      window.clearInterval(id)
      supabase.removeChannel(channel)
    }
  }, [peutGererHelpdesk, rafraichir])

  if (!peutGererHelpdesk()) return <Navigate to="/app" replace />

  return (
    <Page
      title="Connectés"
      subtitle="Personnes actuellement actives dans l’application (bêta et prod). Mise à jour en temps réel."
    >
      {err && <Flash kind="err">{err}</Flash>}
      {loading ? (
        <div style={{ padding: 24 }}><Loading /></div>
      ) : (
        <>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', margin: '0 0 14px' }}>
            {rows.length === 0
              ? 'Personne en ligne pour le moment (activité des 2 dernières minutes).'
              : `${rows.length} connecté${rows.length > 1 ? 's' : ''} · rafraîchi ${tick === 0 ? 'à l’ouverture' : 'à l’instant'}`}
          </p>
          <div style={{
            background: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: 14,
            overflow: 'hidden',
          }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: 'left', background: 'var(--surface)' }}>
                  <th style={th}>Personne</th>
                  <th style={th}>Site</th>
                  <th style={th}>Page</th>
                  <th style={th}>Activité</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.user_id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={td}>
                      <div style={{ fontWeight: 700, color: 'var(--heading)' }}>{nomAffiche(r)}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{r.role || '—'}</div>
                    </td>
                    <td style={td}>{libelleHote(r.hote)}</td>
                    <td style={{ ...td, fontFamily: 'ui-monospace, monospace', fontSize: 12.5 }}>
                      {r.chemin || '—'}
                    </td>
                    <td style={td}>{fmtIlYA(r.secondes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Page>
  )
}

const th = {
  padding: '10px 14px',
  fontSize: 12,
  fontWeight: 700,
  color: 'var(--text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
}
const td = { padding: '12px 14px', verticalAlign: 'top', color: 'var(--text)' }
