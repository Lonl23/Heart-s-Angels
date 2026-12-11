import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Card, Btn, Flash, Loading } from '@/components/ui'
import config from '@/app.config'
import { URL_APP_PROD } from '@/lib/environnement'

const BUCKET = 'modes-emploi'

const AUDIENCES = [
  {
    id: 'volontaire_medical',
    titre: 'Volontaires médicaux',
    desc: 'Joint automatiquement à l’invitation « Configurer le compte » (médical).',
  },
  {
    id: 'volontaire_non_medical',
    titre: 'Volontaires non médicaux',
    desc: 'Joint automatiquement à l’invitation « Configurer le compte » (non médical).',
  },
  {
    id: 'partenaire',
    titre: 'Partenaires',
    desc: 'Joint automatiquement à l’invitation d’accès institution.',
  },
]

function urlPublique(row) {
  if (row.storage_path) {
    const base = String(config.supabase.url || '').replace(/\/$/, '')
    return `${base}/storage/v1/object/public/${BUCKET}/${row.storage_path.split('/').map(encodeURIComponent).join('/')}`
  }
  if (row.fichier) return `${URL_APP_PROD}/guides/${encodeURIComponent(row.fichier)}`
  return null
}

function libelleDepuisFichier(nom) {
  return String(nom || '')
    .replace(/\.pdf$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Mode d’emploi'
}

function sanitiserNom(nom) {
  const base = String(nom || 'document.pdf').replace(/\\/g, '/').split('/').pop()
  const safe = base.replace(/[^A-Za-z0-9._\- ()]/g, '_').replace(/\.+$/, '')
  return /\.pdf$/i.test(safe) ? safe : `${safe || 'document'}.pdf`
}

export default function ModesEmploi() {
  const { peutGererApp } = useAuth()
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const inputs = useRef({})

  async function load() {
    const { data, error } = await supabase
      .from('app_modes_emploi')
      .select('*')
      .order('ordre')
      .order('libelle')
    if (error) setMsg({ kind: 'err', t: error.message })
    setRows(data || [])
  }

  useEffect(() => { load() }, [])

  const parAudience = useMemo(() => {
    const map = Object.fromEntries(AUDIENCES.map(a => [a.id, []]))
    for (const r of rows || []) {
      if (!map[r.audience]) map[r.audience] = []
      map[r.audience].push(r)
    }
    return map
  }, [rows])

  if (!peutGererApp?.()) return <Navigate to="/app" replace />
  if (rows === null) return <div style={{ padding: 24 }}><Loading /></div>

  async function televerser(audience, file) {
    if (!file) return
    if (file.type && file.type !== 'application/pdf') {
      setMsg({ kind: 'err', t: 'PDF uniquement.' })
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      setMsg({ kind: 'err', t: 'Fichier trop volumineux (15 Mo max).' })
      return
    }
    setBusy(audience)
    setMsg(null)
    const fichier = sanitiserNom(file.name)
    const id = crypto.randomUUID?.() || `m${Date.now()}`
    const path = `${audience}/${id}.pdf`
    const up = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: 'application/pdf',
      upsert: false,
    })
    if (up.error) {
      setBusy(null)
      setMsg({ kind: 'err', t: up.error.message })
      return
    }
    const existants = parAudience[audience] || []
    const { error } = await supabase.from('app_modes_emploi').insert({
      audience,
      fichier,
      libelle: libelleDepuisFichier(fichier),
      storage_path: path,
      actif: true,
      ordre: (existants.length + 1) * 10,
    })
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]).catch(() => {})
      setBusy(null)
      setMsg({ kind: 'err', t: error.message })
      return
    }
    setBusy(null)
    setMsg({ kind: 'ok', t: 'Document enregistré — il partira avec les prochaines invitations.' })
    await load()
  }

  async function supprimer(row) {
    if (!confirm(`Supprimer « ${row.libelle} » ?`)) return
    setBusy(row.id)
    setMsg(null)
    if (row.storage_path) {
      await supabase.storage.from(BUCKET).remove([row.storage_path]).catch(() => {})
    }
    const { error } = await supabase.from('app_modes_emploi').delete().eq('id', row.id)
    setBusy(null)
    if (error) { setMsg({ kind: 'err', t: error.message }); return }
    await load()
  }

  return (
    <Page
      title="Modes d’emploi"
      subtitle="Téléverse un PDF : il est joint tout seul aux mails d’invitation du type d’accès."
    >
      {msg && (
        <div onClick={() => setMsg(null)} style={{ cursor: 'pointer' }}>
          <Flash kind={msg.kind === 'err' ? 'err' : 'ok'}>{msg.t}</Flash>
        </div>
      )}
      {AUDIENCES.map(a => {
        const liste = parAudience[a.id] || []
        const enCours = busy === a.id
        return (
          <Card key={a.id} style={{ marginBottom: 16 }}>
            <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--heading)', marginBottom: 4 }}>{a.titre}</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>{a.desc}</div>
            {liste.length === 0 && (
              <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 10 }}>
                Aucun document — le mail n’aura pas de bouton mode d’emploi.
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              {liste.map(r => {
                const href = urlPublique(r)
                return (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      gap: 10,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      padding: '10px 12px',
                      background: 'var(--bg-alt)',
                      borderRadius: 10,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <strong>{r.libelle}</strong>
                      <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)' }}>{r.fichier}</span>
                    </div>
                    {href && (
                      <a className="ha-gps-btn" href={href} target="_blank" rel="noopener noreferrer">Ouvrir</a>
                    )}
                    <Btn kind="soft" disabled={!!busy} onClick={() => supprimer(r)}>Supprimer</Btn>
                  </div>
                )
              })}
            </div>
            <input
              ref={el => { inputs.current[a.id] = el }}
              type="file"
              accept="application/pdf,.pdf"
              style={{ display: 'none' }}
              onChange={e => {
                const f = e.target.files?.[0]
                e.target.value = ''
                televerser(a.id, f)
              }}
            />
            <Btn
              disabled={!!busy}
              onClick={() => inputs.current[a.id]?.click()}
            >
              {enCours ? 'Téléversement…' : 'Téléverser un PDF'}
            </Btn>
          </Card>
        )
      })}
    </Page>
  )
}
