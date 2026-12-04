import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Card, Btn, Loading, Flash, Tabs } from '@/components/ui'
import { LIB_ACTION, lblCleJournal, heureJournal } from './journalLabels'
import { exporterJournalExcel, exporterJournalPdf } from './journalExport'

/**
 * Onglet Informatique — journal d’accès / modifications du dossier de préparation.
 * Visible uniquement IT / présidence / récolteur.
 */
export default function OngletInformatique({ souhaitId, souhait }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState(null)
  const [filtre, setFiltre] = useState('tous')
  const [exportBusy, setExportBusy] = useState(null)

  useEffect(() => {
    let cancel = false
    ;(async () => {
      setErr(null)
      const { data, error } = await supabase
        .from('souhait_journal')
        .select('id,personne,action,detail,created_at,profile_id')
        .eq('souhait_id', souhaitId)
        .order('created_at', { ascending: false })
        .limit(500)
      if (cancel) return
      if (error) {
        setErr(error.message)
        setRows([])
      } else {
        setRows(data || [])
      }
    })()
    return () => { cancel = true }
  }, [souhaitId])

  const filtres = useMemo(() => {
    const all = rows || []
    const acces = all.filter(r => r.action === 'entree' || r.action === 'sortie')
    const mods = all.filter(r => r.action === 'modification')
    return { tous: all, acces, modifications: mods }
  }, [rows])

  const visibles = filtres[filtre] || filtres.tous

  const stats = useMemo(() => {
    const all = rows || []
    const personnes = new Set(all.map(r => r.personne || r.profile_id).filter(Boolean))
    return {
      total: all.length,
      acces: filtres.acces.length,
      mods: filtres.modifications.length,
      personnes: personnes.size,
    }
  }, [rows, filtres])

  async function exporter(kind) {
    setExportBusy(kind)
    setErr(null)
    try {
      if (kind === 'excel') exporterJournalExcel(visibles, souhait)
      else await exporterJournalPdf(visibles, souhait)
    } catch (e) {
      setErr(e.message || 'Export impossible')
    } finally {
      setExportBusy(null)
    }
  }

  if (rows === null) return <Loading />

  return (
    <div>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontWeight: 750, fontSize: '1.05rem', color: 'var(--heading)' }}>
              Journal d’accès au dossier
            </div>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45, maxWidth: 520 }}>
              Accès à la préparation et modifications du dossier patient.
              Réservé à l’informatique, la présidence et les récolteurs.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn kind="soft" disabled={!!exportBusy || !visibles.length} onClick={() => exporter('excel')}>
              {exportBusy === 'excel' ? '…' : 'Exporter Excel'}
            </Btn>
            <Btn kind="soft" disabled={!!exportBusy || !visibles.length} onClick={() => exporter('pdf')}>
              {exportBusy === 'pdf' ? '…' : 'Exporter PDF'}
            </Btn>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          <Stat n={stats.total} l="événements" />
          <Stat n={stats.acces} l="accès / sorties" />
          <Stat n={stats.mods} l="modifications" />
          <Stat n={stats.personnes} l="personnes" />
        </div>
      </Card>

      {err && <Flash kind="err">{err}</Flash>}

      <div style={{ marginTop: 12 }}>
        <Tabs
          value={filtre}
          onChange={setFiltre}
          items={[
            { v: 'tous', l: 'Tout', badge: stats.total },
            { v: 'acces', l: 'Accès dossier', badge: stats.acces },
            { v: 'modifications', l: 'Modifications', badge: stats.mods },
          ]}
        />
      </div>

      <Card style={{ marginTop: 4 }}>
        {visibles.length === 0 ? (
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>Aucune trace pour ce filtre.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {visibles.map(r => (
              <LigneJournal key={r.id} row={r} />
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function Stat({ n, l }) {
  return (
    <span style={{
      fontSize: 12.5, fontWeight: 650, borderRadius: 99, padding: '4px 10px',
      background: 'rgba(27,176,206,.12)', color: '#0E4A5A',
    }}>
      {n} {l}
    </span>
  )
}

function LigneJournal({ row }) {
  const action = LIB_ACTION[row.action] || row.action
  const cles = row.action === 'modification' && Array.isArray(row.detail?.cles)
    ? row.detail.cles.map(lblCleJournal)
    : null
  let sous = null
  if (row.action === 'entree' && row.detail?.a) sous = `Ouverture ${heureJournal(row.detail.a)}`
  if (row.action === 'sortie' && (row.detail?.de || row.detail?.a)) {
    sous = `Session ${heureJournal(row.detail.de)} → ${heureJournal(row.detail.a)}`
  }

  const couleur = row.action === 'modification'
    ? '#9A6700'
    : row.action === 'entree'
      ? '#0E4A5A'
      : '#5A6A6E'

  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
      padding: '12px 0', borderBottom: '1px solid var(--border)', fontSize: 13.5,
    }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div>
          <span style={{
            fontWeight: 700, color: couleur, marginRight: 6,
          }}>{action}</span>
          {row.personne ? <span style={{ color: 'var(--text)' }}>· {row.personne}</span> : null}
        </div>
        {cles?.length ? (
          <div style={{ marginTop: 4, color: 'var(--text-muted)', fontSize: 12.5, lineHeight: 1.4 }}>
            Champs : {cles.join(' · ')}
          </div>
        ) : null}
        {sous ? (
          <div style={{ marginTop: 3, color: 'var(--text-faint)', fontSize: 12 }}>{sous}</div>
        ) : null}
      </div>
      <div style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap', fontSize: 12.5 }}>
        {heureJournal(row.created_at)}
      </div>
    </div>
  )
}
