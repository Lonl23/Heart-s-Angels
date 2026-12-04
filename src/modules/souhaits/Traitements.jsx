import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Card, Btn, F, Sel, Flash, Modal, lbl } from '@/components/ui'
import { recalcPerfusion, debitLabel, LIQUIDES } from './medCalc'
import { analyserDocumentMedical, medicamentsDepuisAnalyse } from './analyserDocumentMedical'
import { uploadDocSejour } from './sejour'
import { chercherCbip, enrichirLigneAvecCbip, VOIES_TRAITEMENT } from './cbipApi'

const HEURES = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0') + ':00')
const aPerfusion = m => {
  const p = m.perfusion || {}
  return !!(p.debit_ml_h || p.debit_gttes_min || p.volume_ml || p.type_liquide || p.quantite_med)
}

function nid() {
  return (crypto.randomUUID && crypto.randomUUID()) || ('m-' + Math.random().toString(36).slice(2, 10))
}

function videForm() {
  return {
    type_admin: 'programme',
    horaires: [],
    perfusion: {},
    estPerf: false,
    medicament: '',
    marque: '',
    dci: '',
    dosage: '',
    voie: '',
    posologie_max: '',
    notes: '',
    cbip_cnk: null,
    posologie_cbip: '',
  }
}

export default function Traitements({ souhaitId, readOnly = false }) {
  const [internes, setInternes] = useState([])
  const [partenaire, setPartenaire] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(null)
  const [revue, setRevue] = useState(null)
  const [busyImport, setBusyImport] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => { load() }, [souhaitId])

  async function load() {
    setLoading(true)
    const { data: ints } = await supabase.from('souhait_medicaments').select('*').eq('souhait_id', souhaitId).order('created_at')
    setInternes(ints || [])
    const { data: dem } = await supabase.from('demandes_souhaits').select('id').eq('souhait_id', souhaitId).limit(1)
    if (dem?.[0]) {
      const { data: pm } = await supabase.from('souhait_medicaments').select('*').eq('demande_id', dem[0].id)
      setPartenaire(pm || [])
    } else setPartenaire([])
    setLoading(false)
  }

  function payloadDepuisForm(f) {
    return {
      souhait_id: souhaitId,
      medicament: f.medicament,
      marque: f.marque || null,
      dci: f.dci || null,
      dosage: f.dosage || null,
      voie: f.voie || null,
      type_admin: f.type_admin || 'programme',
      horaires: f.type_admin === 'programme' ? (f.horaires || []) : null,
      perfusion: f.estPerf ? (f.perfusion || {}) : {},
      posologie_max: f.type_admin === 'si_necessaire' ? (f.posologie_max || null) : null,
      notes: f.notes || null,
      cbip_cnk: f.cbip_cnk || null,
      posologie_cbip: f.posologie_cbip || null,
    }
  }

  async function save(f) {
    const payload = payloadDepuisForm(f)
    if (f.id) await supabase.from('souhait_medicaments').update(payload).eq('id', f.id)
    else await supabase.from('souhait_medicaments').insert(payload)
    setForm(null)
    setMsg({ ok: true, t: 'Traitement enregistré.' })
    load()
  }

  async function supprimer(m) {
    if (!confirm('Supprimer ce traitement ?')) return
    await supabase.from('souhait_medicaments').delete().eq('id', m.id)
    load()
  }

  function editer(m) {
    setForm({
      ...videForm(),
      ...m,
      horaires: Array.isArray(m.horaires) ? m.horaires : [],
      perfusion: m.perfusion || {},
      estPerf: aPerfusion(m),
    })
  }

  async function analyserFeuille(file) {
    if (!file || readOnly) return
    setBusyImport(true)
    setMsg(null)
    try {
      await uploadDocSejour(souhaitId, 'feuille-traitements', file).catch(() => null)
      // Gemini d’abord (scans) ; si la clé serveur est HS, repli analyse locale PDF texte.
      let data
      try {
        data = await analyserDocumentMedical(file, 'traitements', { forcerGemini: true })
      } catch (e) {
        if (e?.code === 'bad_gemini_key' || /clé gemini|api key not valid/i.test(e?.message || '')) {
          try {
            data = await analyserDocumentMedical(file, 'traitements')
            setMsg({
              ok: false,
              t: 'IA indisponible (clé Gemini serveur invalide). Repli sur l’analyse locale du PDF — revérifiez bien chaque ligne.',
            })
          } catch {
            throw e
          }
        } else {
          throw e
        }
      }
      const rows = medicamentsDepuisAnalyse(data)
      if (!rows.length) {
        setMsg({ ok: false, t: 'Aucune ligne détectée. Encodez à la main ou réessayez avec une photo plus nette.' })
      } else {
        const enrichis = []
        for (const r of rows) enrichis.push(await enrichirLigneAvecCbip({ ...r, _tmp: nid() }))
        setRevue({
          source: data._source || 'ia',
          fichier: file.name || 'document',
          lignes: enrichis,
          note: 'L’IA peut se tromper. Cochez uniquement les lignes exactes, corrigez-les, puis validez l’encodage.',
        })
      }
    } catch (e) {
      setMsg({ ok: false, t: e.message || 'Import impossible.' })
    }
    setBusyImport(false)
  }

  async function validerRevue() {
    if (!revue) return
    const aEncoder = (revue.lignes || []).filter(r => r._inclus && (r.medicament || '').trim())
    if (!aEncoder.length) {
      setMsg({ ok: false, t: 'Aucune ligne cochée à encoder.' })
      return
    }
    const payloads = aEncoder.map(r => payloadDepuisForm({
      ...videForm(),
      ...r,
      estPerf: false,
      perfusion: {},
    }))
    const { error } = await supabase.from('souhait_medicaments').insert(payloads)
    if (error) {
      setMsg({ ok: false, t: error.message || 'Enregistrement impossible.' })
      return
    }
    setRevue(null)
    setMsg({ ok: true, t: `${payloads.length} traitement(s) encodés après relecture.` })
    load()
  }

  if (loading) return <p style={{ color: 'var(--text-muted)' }}>Chargement…</p>

  return (
    <div>
      {partenaire.length > 0 && (
        <Card style={{ marginBottom: 14, background: 'var(--bg-alt)' }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
            Transmis par le partenaire (lecture seule)
          </div>
          {partenaire.map(m => <LigneMed key={m.id} m={m} />)}
        </Card>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 600, color: 'var(--heading)' }}>Traitements (interne)</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Recherche CBIP (marque ↔ DCI) · scan avec relecture obligatoire</div>
        </div>
        {!readOnly && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', cursor: busyImport ? 'wait' : 'pointer' }}>
              <span style={{
                display: 'inline-block', padding: '8px 14px', borderRadius: 10,
                border: '1.5px solid var(--border)', background: 'var(--surface)',
                fontSize: 13.5, fontWeight: 600, color: 'var(--text)',
                opacity: busyImport ? 0.6 : 1,
              }}>
                {busyImport ? 'Analyse…' : 'Scanner / ajouter un document'}
              </span>
              <input
                type="file"
                accept="application/pdf,image/*"
                capture="environment"
                disabled={busyImport}
                style={{ display: 'none' }}
                onChange={e => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) analyserFeuille(f)
                }}
              />
            </label>
            <Btn onClick={() => setForm(videForm())}>+ Ajouter</Btn>
          </div>
        )}
      </div>

      {msg && <Flash kind={msg.ok ? 'ok' : 'err'}>{msg.t}</Flash>}
      {busyImport && (
        <Card style={{ marginBottom: 12, fontSize: 13, color: 'var(--text-muted)' }}>
          Analyse du document en cours (IA)… Les propositions devront être revérifiées avant encodage.
        </Card>
      )}

      {internes.length === 0 ? (
        <Card>Aucun traitement interne.</Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {internes.map(m => (
            <Card key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <LigneMed m={m} />
              {!readOnly && (
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <Btn kind="soft" onClick={() => editer(m)} style={{ padding: '5px 10px' }}>Modifier</Btn>
                  <Btn kind="danger" onClick={() => supprimer(m)} style={{ padding: '5px 10px' }}>✕</Btn>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {form && (
        <PopupTraitement
          form={form}
          setForm={setForm}
          onSave={save}
          onClose={() => setForm(null)}
        />
      )}

      {revue && (
        <PopupRevueImport
          revue={revue}
          setRevue={setRevue}
          onValider={validerRevue}
          onClose={() => setRevue(null)}
        />
      )}
    </div>
  )
}

function LigneMed({ m }) {
  const p = m.perfusion || {}
  const perf = aPerfusion(m)
  return (
    <div style={{ borderLeft: '3px solid var(--accent)', padding: '2px 0 2px 10px', flex: 1 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
        {m.medicament}
        {m.dosage && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> · {m.dosage}</span>}
        {m.type_admin === 'si_necessaire' && <span style={{ marginLeft: 6, fontSize: 11.5, color: '#BA7517', fontWeight: 700 }}>SI NÉCESSAIRE</span>}
        {perf && <span style={{ marginLeft: 6, fontSize: 11.5, color: '#185FA5', fontWeight: 700 }}>PERFUSION</span>}
        {m.cbip_cnk && <span style={{ marginLeft: 6, fontSize: 11.5, color: '#1A6B7C', fontWeight: 700 }}>CBIP</span>}
      </div>
      {(m.marque || m.dci) && (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          {[m.marque && `Marque : ${m.marque}`, m.dci && `DCI : ${m.dci}`].filter(Boolean).join(' · ')}
        </div>
      )}
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{[m.voie, debitLabel(m)].filter(Boolean).join(' · ')}</div>
      {perf && (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          {[p.type_liquide, p.volume_ml && `${p.volume_ml} ml`, p.quantite_med && `contient ${p.quantite_med}`, p.duree_min && `durée ${p.duree_min} min`].filter(Boolean).join(' · ')}
        </div>
      )}
      {m.type_admin === 'programme' && Array.isArray(m.horaires) && m.horaires.length > 0 && (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Heures : {m.horaires.join(', ')}</div>
      )}
      {m.type_admin === 'si_necessaire' && m.posologie_max && (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Max/jour : {m.posologie_max}</div>
      )}
      {m.notes && <div style={{ fontSize: 12, color: 'var(--text-2)' }}>{m.notes}</div>}
    </div>
  )
}

function PopupTraitement({ form, setForm, onSave, onClose }) {
  const set = (k, v) => setForm(s => ({ ...s, [k]: v }))
  const setPerf = (k, v) => setForm(s => ({ ...s, perfusion: recalcPerfusion({ ...(s.perfusion || {}), [k]: v }, k) }))
  const [saving, setSaving] = useState(false)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState([])
  const [busyCbip, setBusyCbip] = useState(false)
  const t = form.type_admin || 'programme'
  const heures = Array.isArray(form.horaires) ? form.horaires : []
  const toggleH = h => set('horaires', heures.includes(h) ? heures.filter(x => x !== h) : [...heures, h].sort())
  const p = form.perfusion || {}

  useEffect(() => {
    const query = q.trim() || [form.marque, form.medicament, form.dci].filter(Boolean).join(' ')
    if (query.trim().length < 2) { setHits([]); return }
    let stop = false
    setBusyCbip(true)
    const timer = setTimeout(() => {
      chercherCbip(query, 12).then(rows => {
        if (!stop) { setHits(rows); setBusyCbip(false) }
      }).catch(() => { if (!stop) { setHits([]); setBusyCbip(false) } })
    }, 280)
    return () => { stop = true; clearTimeout(timer) }
  }, [q, form.marque, form.medicament, form.dci])

  function appliquerCbip(hit) {
    if (!hit) return
    setForm(s => ({
      ...s,
      medicament: hit.specialite || hit.marque || s.medicament,
      marque: hit.marque || s.marque,
      dci: hit.dci || s.dci,
      dosage: s.dosage || hit.dosage || '',
      voie: s.voie || hit.voie || '',
      cbip_cnk: hit.cnk,
      posologie_cbip: hit.posologie || '',
    }))
    setQ('')
    setHits([])
  }

  async function go() {
    if (!form.medicament?.trim()) { alert('Nom du médicament requis.'); return }
    setSaving(true)
    try { await onSave(form) } finally { setSaving(false) }
  }

  return (
    <Modal
      title={form.id ? 'Modifier le traitement' : 'Nouveau traitement'}
      xl
      onClose={onClose}
      footer={
        <>
          <Btn onClick={go} disabled={saving}>{saving ? '…' : 'Enregistrer'}</Btn>
          <Btn kind="soft" onClick={onClose}>Annuler</Btn>
        </>
      }
    >
      <div style={{ marginBottom: 12 }}>
        <label style={lbl}>Recherche CBIP (marque ou DCI)</label>
        <input
          className="ha-search"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="ex. Dafalgan, paracétamol, morphine…"
          style={{ width: '100%' }}
          autoFocus={!form.id}
        />
        {busyCbip && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>Recherche CBIP…</div>}
        {hits.length > 0 && (
          <div className="ha-pluri-dup" style={{ marginTop: 8, maxHeight: 220, overflow: 'auto' }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Suggestions CBIP — cliquez pour lier</div>
            {hits.map(h => (
              <button
                key={h.cnk}
                type="button"
                className="ha-pick-row"
                style={{ width: '100%', textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer', padding: '8px 0' }}
                onClick={() => appliquerCbip(h)}
              >
                <div style={{ fontWeight: 600 }}>{h.marque || h.specialite}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {[h.specialite !== h.marque ? h.specialite : '', h.dci && `DCI : ${h.dci}`, h.dosage, h.voie].filter(Boolean).join(' · ')}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(160px, 100%),1fr))', gap: '0 12px' }}>
        <F label="Médicament (libellé mission)" value={form.medicament || ''} set={v => set('medicament', v)} required />
        <F label="Marque" value={form.marque || ''} set={v => set('marque', v)} placeholder="spécialité commerciale" />
        <F label="DCI" value={form.dci || ''} set={v => set('dci', v)} placeholder="principe actif" />
        <F label="Dosage" value={form.dosage || ''} set={v => set('dosage', v)} />
        <Sel label="Voie" value={form.voie || ''} set={v => set('voie', v)} options={VOIES_TRAITEMENT} />
      </div>

      {form.cbip_cnk && (
        <div style={{ fontSize: 12.5, color: '#1A6B7C', marginBottom: 10 }}>
          Lié au CBIP · CNK {form.cbip_cnk}
          <Btn kind="soft" style={{ marginLeft: 8, padding: '2px 8px' }} onClick={() => setForm(s => ({ ...s, cbip_cnk: null, posologie_cbip: '' }))}>Délier</Btn>
        </div>
      )}

      {form.posologie_cbip && (
        <details style={{ marginBottom: 12, border: '1px solid var(--border)', borderRadius: 10, padding: '8px 12px', background: 'var(--surface)' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 650 }}>Posologie CBIP (référence)</summary>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 12.5, margin: '8px 0 0', color: 'var(--text-2)' }}>{form.posologie_cbip}</pre>
        </details>
      )}

      <label style={lbl}>Type</label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {[['programme', 'Programmé'], ['si_necessaire', 'Si nécessaire']].map(([v, l]) => (
          <button
            key={v}
            type="button"
            onClick={() => set('type_admin', v)}
            style={{
              padding: '7px 14px', borderRadius: 99,
              border: `1.5px solid ${t === v ? 'var(--accent)' : 'var(--border)'}`,
              background: t === v ? 'var(--accent)' : 'var(--card)',
              color: t === v ? '#fff' : 'var(--text-2)',
              fontSize: 13, fontWeight: 600, cursor: 'pointer',
            }}
          >{l}</button>
        ))}
      </div>

      {t === 'programme' && (
        <div style={{ marginBottom: 12 }}>
          <label style={lbl}>Heures d&apos;administration</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(62px,1fr))', gap: 6 }}>
            {HEURES.map(h => {
              const on = heures.includes(h)
              return (
                <button
                  key={h}
                  type="button"
                  onClick={() => toggleH(h)}
                  style={{
                    padding: '8px 4px', borderRadius: 8,
                    border: `1.5px solid ${on ? '#3B6D11' : 'var(--border)'}`,
                    background: on ? '#EAF3DE' : 'var(--surface)',
                    color: on ? '#3B6D11' : 'var(--text-2)',
                    fontSize: 12.5, fontWeight: on ? 700 : 500, cursor: 'pointer',
                  }}
                >{h}</button>
              )
            })}
          </div>
          {heures.length > 0 && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>Sélectionnées : {heures.join(', ')}</div>}
        </div>
      )}

      {t === 'si_necessaire' && (
        <F label="Posologie maximale sur la journée" value={form.posologie_max || ''} set={v => set('posologie_max', v)} placeholder="ex: max 4 g / 24 h" />
      )}

      <label style={{ ...lbl, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginTop: 4 }}>
        <input type="checkbox" checked={!!form.estPerf} onChange={e => set('estPerf', e.target.checked)} style={{ width: 16, height: 16 }} />
        Perfusion (débit, volume, dilution…)
      </label>
      {form.estPerf && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', margin: '8px 0' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(150px, 100%),1fr))', gap: '0 12px' }}>
            <Sel label="Type de perfusion (si dilution)" value={p.type_liquide || ''} set={v => setPerf('type_liquide', v)} options={LIQUIDES.map(x => ({ v: x, l: x || '—' }))} />
            <F label="Quantité de médicament dans la perfusion" value={p.quantite_med || ''} set={v => setPerf('quantite_med', v)} placeholder="ex: 1 g, 40 mg" />
            <F label="Volume de la perfusion (ml)" type="number" value={p.volume_ml ?? ''} set={v => setPerf('volume_ml', v)} />
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '8px 0 4px' }}>
            Débit — encodez ml/h <b>ou</b> gouttes/min <b>ou</b> la durée : le reste se calcule (1 ml = 20 gttes).
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: '0 12px' }}>
            <F label="Débit (ml/h)" type="number" value={p.debit_ml_h ?? ''} set={v => setPerf('debit_ml_h', v)} />
            <F label="Débit (gouttes/min)" type="number" value={p.debit_gttes_min ?? ''} set={v => setPerf('debit_gttes_min', v)} />
            <F label="Durée (min)" type="number" value={p.duree_min ?? ''} set={v => setPerf('duree_min', v)} />
          </div>
        </div>
      )}

      <F label="Notes" value={form.notes || ''} set={v => set('notes', v)} />
    </Modal>
  )
}

function PopupRevueImport({ revue, setRevue, onValider, onClose }) {
  const [busy, setBusy] = useState(false)
  const lignes = revue.lignes || []
  const inclus = lignes.filter(r => r._inclus).length

  function maj(i, patch) {
    setRevue(r => ({
      ...r,
      lignes: r.lignes.map((l, idx) => (idx === i ? { ...l, ...patch } : l)),
    }))
  }

  function appliquerHit(i, hit) {
    if (!hit) return
    maj(i, {
      medicament: hit.specialite || hit.marque,
      marque: hit.marque,
      dci: hit.dci,
      dosage: hit.dosage || lignes[i].dosage,
      voie: hit.voie || lignes[i].voie,
      cbip_cnk: hit.cnk,
      posologie_cbip: hit.posologie || '',
      _cbip: hit,
    })
  }

  async function go() {
    setBusy(true)
    try { await onValider() } finally { setBusy(false) }
  }

  return (
    <Modal
      title="Relecture avant encodage"
      xl
      onClose={onClose}
      footer={
        <>
          <Btn onClick={go} disabled={busy || !inclus}>{busy ? '…' : `Encoder ${inclus} ligne(s) validée(s)`}</Btn>
          <Btn kind="soft" onClick={onClose}>Annuler</Btn>
        </>
      }
    >
      <div style={{
        background: '#FFF6E8', border: '1px solid #E8C48A', borderRadius: 12,
        padding: '10px 12px', marginBottom: 12, fontSize: 13.5,
      }}>
        <strong>Vérification obligatoire.</strong> {revue.note}
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
          Document : {revue.fichier} · source {revue.source}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {lignes.map((r, i) => (
          <div
            key={r._tmp || i}
            style={{
              border: `1.5px solid ${r._inclus ? 'var(--accent)' : 'var(--border)'}`,
              borderRadius: 12, padding: 12,
              opacity: r._inclus ? 1 : 0.55,
              background: 'var(--card)',
            }}
          >
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={!!r._inclus}
                onChange={e => maj(i, { _inclus: e.target.checked })}
                style={{ width: 18, height: 18 }}
              />
              <span style={{ fontWeight: 700 }}>Inclure dans l’encodage officiel</span>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(140px, 100%),1fr))', gap: '0 10px' }}>
              <F label="Médicament" value={r.medicament || ''} set={v => maj(i, { medicament: v })} />
              <F label="Marque" value={r.marque || ''} set={v => maj(i, { marque: v })} />
              <F label="DCI" value={r.dci || ''} set={v => maj(i, { dci: v })} />
              <F label="Dosage" value={r.dosage || ''} set={v => maj(i, { dosage: v })} />
              <Sel label="Voie" value={r.voie || ''} set={v => maj(i, { voie: v })} options={VOIES_TRAITEMENT} />
              <Sel
                label="Type"
                value={r.type_admin || 'programme'}
                set={v => maj(i, { type_admin: v })}
                options={[{ v: 'programme', l: 'Programmé' }, { v: 'si_necessaire', l: 'Si nécessaire' }]}
              />
            </div>
            {r.type_admin === 'programme' && (
              <F
                label="Horaires (séparés par virgule)"
                value={(r.horaires || []).join(', ')}
                set={v => maj(i, { horaires: v.split(/[,;]/).map(x => x.trim()).filter(Boolean) })}
                placeholder="08:00, 20:00"
              />
            )}
            {r.type_admin === 'si_necessaire' && (
              <F label="Posologie max / jour" value={r.posologie_max || ''} set={v => maj(i, { posologie_max: v })} />
            )}
            <F label="Notes" value={r.notes || ''} set={v => maj(i, { notes: v })} />
            {r._cbip && (
              <div style={{ fontSize: 12.5, color: '#1A6B7C', marginTop: 4 }}>
                Suggestion CBIP : {r._cbip.marque || r._cbip.specialite} · DCI {r._cbip.dci || '—'} · CNK {r._cbip.cnk}
              </div>
            )}
            {(r._cbip_hits || []).length > 1 && (
              <div style={{ marginTop: 6 }}>
                <label style={lbl}>Autre match CBIP</label>
                <select
                  value={r.cbip_cnk || ''}
                  onChange={e => {
                    const hit = (r._cbip_hits || []).find(h => h.cnk === e.target.value)
                    if (hit) appliquerHit(i, hit)
                  }}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                >
                  {(r._cbip_hits || []).map(h => (
                    <option key={h.cnk} value={h.cnk}>{[h.marque || h.specialite, h.dci, h.dosage].filter(Boolean).join(' — ')}</option>
                  ))}
                </select>
              </div>
            )}
            {!r._cbip && (
              <div style={{ fontSize: 12.5, color: '#A32D2D', marginTop: 4 }}>Aucun lien CBIP automatique — vérifiez le nom à la main.</div>
            )}
          </div>
        ))}
      </div>
    </Modal>
  )
}
