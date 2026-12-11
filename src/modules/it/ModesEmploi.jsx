import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Card, Btn, F, Flash, Loading } from '@/components/ui'
import { URL_APP_PROD } from '@/lib/environnement'

const AUDIENCES = [
  {
    id: 'volontaire_medical',
    titre: 'Volontaires médicaux',
    desc: 'Envoyés avec l’invitation « Configurer le compte » (type médical).',
  },
  {
    id: 'volontaire_non_medical',
    titre: 'Volontaires non médicaux',
    desc: 'Envoyés avec l’invitation « Configurer le compte » (type non médical).',
  },
  {
    id: 'partenaire',
    titre: 'Partenaires',
    desc: 'Envoyés avec l’invitation d’accès institution (Administration → Partenaires).',
  },
]

/** Fichiers déjà présents sous /guides/ — on peut en ajouter d’autres si uploadés sur le serveur. */
const CATALOGUE = [
  { fichier: 'Mode-emploi-volontaire-medical.pdf', libelle: 'Mode d’emploi volontaire médical' },
  { fichier: 'Mode-emploi-volontaire-non-medical.pdf', libelle: 'Mode d’emploi volontaire non médical' },
  { fichier: 'Mode-emploi-partenaire.pdf', libelle: 'Mode d’emploi partenaire' },
]

function urlGuide(fichier) {
  return `${URL_APP_PROD}/guides/${encodeURIComponent(fichier)}`
}

export default function ModesEmploi() {
  const { peutGererApp } = useAuth()
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [ajout, setAjout] = useState({})

  async function load() {
    const { data, error } = await supabase
      .from('app_modes_emploi')
      .select('*')
      .order('ordre')
      .order('libelle')
    if (error) setMsg({ kind: 'err', t: error.message })
    else setRows(data || [])
  }

  useEffect(() => { load() }, [])

  const parAudience = useMemo(() => {
    const map = Object.fromEntries(AUDIENCES.map(a => [a.id, []]))
    for (const r of rows) {
      if (!map[r.audience]) map[r.audience] = []
      map[r.audience].push(r)
    }
    return map
  }, [rows])

  if (!peutGererApp?.()) return <Navigate to="/app" replace />

  async function basculer(row) {
    setBusy(true)
    setMsg(null)
    const { error } = await supabase
      .from('app_modes_emploi')
      .update({ actif: !row.actif })
      .eq('id', row.id)
    setBusy(false)
    if (error) { setMsg({ kind: 'err', t: error.message }); return }
    await load()
  }

  async function supprimer(row) {
    if (!confirm(`Retirer « ${row.libelle} » pour ${libAudience(row.audience)} ?`)) return
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.from('app_modes_emploi').delete().eq('id', row.id)
    setBusy(false)
    if (error) { setMsg({ kind: 'err', t: error.message }); return }
    await load()
  }

  async function ajouter(audience) {
    const form = ajout[audience] || {}
    const fichier = String(form.fichier || '').trim()
    const libelle = String(form.libelle || '').trim()
      || CATALOGUE.find(c => c.fichier === fichier)?.libelle
      || fichier
    if (!/^[A-Za-z0-9._\-]+\.pdf$/.test(fichier)) {
      setMsg({ kind: 'err', t: 'Nom de fichier PDF invalide (ex. Mode-emploi-partenaire.pdf).' })
      return
    }
    setBusy(true)
    setMsg(null)
    const existants = parAudience[audience] || []
    const { error } = await supabase.from('app_modes_emploi').insert({
      audience,
      fichier,
      libelle,
      actif: true,
      ordre: (existants.length + 1) * 10,
    })
    setBusy(false)
    if (error) {
      setMsg({ kind: 'err', t: error.code === '23505' ? 'Ce fichier est déjà associé à ce type d’accès.' : error.message })
      return
    }
    setAjout(s => ({ ...s, [audience]: { fichier: '', libelle: '' } }))
    setMsg({ kind: 'ok', t: 'Mode d’emploi ajouté. Il sera proposé dans le prochain mail d’invitation.' })
    await load()
  }

  function choisirCatalogue(audience, fichier) {
    const cat = CATALOGUE.find(c => c.fichier === fichier)
    setAjout(s => ({
      ...s,
      [audience]: {
        fichier,
        libelle: cat?.libelle || s[audience]?.libelle || '',
      },
    }))
  }

  return (
    <Page
      title="Modes d’emploi"
      subtitle="Quels PDF /guides/ joindre au mail quand on configure un accès volontaire ou partenaire."
    >
      {msg && (
        <div onClick={() => setMsg(null)} style={{ cursor: 'pointer' }}>
          <Flash kind={msg.kind === 'err' ? 'err' : 'ok'}>{msg.t}</Flash>
        </div>
      )}
      <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 16, maxWidth: 720 }}>
        Les fichiers doivent être présents sur le serveur sous <code>/guides/</code>.
        Plusieurs modes d’emploi peuvent être activés par type d’accès : chaque mail d’invitation affichera un bouton de téléchargement par document actif.
      </p>
      {!rows && <Loading />}
      {AUDIENCES.map(a => {
        const liste = parAudience[a.id] || []
        const form = ajout[a.id] || { fichier: '', libelle: '' }
        const deja = new Set(liste.map(r => r.fichier))
        const dispo = CATALOGUE.filter(c => !deja.has(c.fichier))
        return (
          <Card key={a.id} style={{ marginBottom: 16 }}>
            <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--heading)', marginBottom: 4 }}>{a.titre}</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>{a.desc}</div>
            {liste.length === 0 && (
              <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 10 }}>
                Aucun mode d’emploi — le mail d’invitation n’affichera pas de bouton PDF.
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {liste.map(r => (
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
                    opacity: r.actif ? 1 : 0.55,
                  }}
                >
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 1, minWidth: 200, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={!!r.actif}
                      disabled={busy}
                      onChange={() => basculer(r)}
                    />
                    <span>
                      <strong>{r.libelle}</strong>
                      <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)' }}>{r.fichier}</span>
                    </span>
                  </label>
                  <a className="ha-gps-btn" href={urlGuide(r.fichier)} target="_blank" rel="noopener noreferrer">Ouvrir</a>
                  <Btn kind="soft" disabled={busy} onClick={() => supprimer(r)}>Retirer</Btn>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Ajouter un mode d’emploi</div>
              {dispo.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  {dispo.map(c => (
                    <Btn key={c.fichier} kind="soft" disabled={busy} onClick={() => choisirCatalogue(a.id, c.fichier)}>
                      {c.libelle}
                    </Btn>
                  ))}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
                <F
                  label="Fichier (/guides/…)"
                  value={form.fichier}
                  set={v => setAjout(s => ({ ...s, [a.id]: { ...form, fichier: v } }))}
                  placeholder="Mode-emploi-….pdf"
                />
                <F
                  label="Libellé (bouton du mail)"
                  value={form.libelle}
                  set={v => setAjout(s => ({ ...s, [a.id]: { ...form, libelle: v } }))}
                  placeholder="Mode d’emploi…"
                />
              </div>
              <div style={{ marginTop: 8 }}>
                <Btn disabled={busy || !form.fichier} onClick={() => ajouter(a.id)}>Ajouter</Btn>
              </div>
            </div>
          </Card>
        )
      })}
    </Page>
  )
}

function libAudience(id) {
  return AUDIENCES.find(a => a.id === id)?.titre || id
}
