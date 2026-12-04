import { useEffect, useState, useCallback } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Card, Empty, Loading, Btn, F, TA, Sel, Modal, Flash } from '@/components/ui'
import { SCHEMAS, schemaPourPlaque, aSchemaCarrosserie } from '@/modules/souhaits/carrosserieSchemas'
import { CarrosserieVue } from '@/modules/souhaits/CheckCarrosserie'

const BUCKET = 'flotte-docs'
const MIME_OK = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']

const DOCS = [
  { key: 'controle_technique', label: 'Contrôle technique', besoinValidite: true },
  { key: 'assurance', label: 'Assurance', besoinValidite: true },
  { key: 'immatriculation', label: 'Certificat d’immatriculation', besoinValidite: false },
]

const SCHEMA_OPTS = [
  { v: '', l: '— Aucun schéma SVG —' },
  ...Object.values(SCHEMAS).map(s => ({ v: s.id, l: s.label })),
]

function fmtKm(n) {
  if (n == null || n === '') return '—'
  const x = Number(n)
  if (!Number.isFinite(x)) return '—'
  return `${Math.round(x).toLocaleString('fr-BE')} km`
}

function fmtDate(d) {
  if (!d) return null
  const s = String(d).slice(0, 10)
  const [y, m, j] = s.split('-')
  if (!y || !m || !j) return s
  return `${j}/${m}/${y}`
}

function statutDoc(meta, besoinValidite) {
  if (!meta?.path) return { t: 'Manquant', c: '#A32D2D', bg: '#FCEBEB' }
  if (!besoinValidite || !meta.date_validite) return { t: 'Présent', c: '#3B6D11', bg: '#EAF3DE' }
  const today = new Date().toISOString().slice(0, 10)
  const bientôt = new Date()
  bientôt.setDate(bientôt.getDate() + 45)
  const lim = bientôt.toISOString().slice(0, 10)
  if (meta.date_validite < today) return { t: `Expiré (${fmtDate(meta.date_validite)})`, c: '#A32D2D', bg: '#FCEBEB' }
  if (meta.date_validite <= lim) return { t: `Expire le ${fmtDate(meta.date_validite)}`, c: '#9A6700', bg: '#FFF3CD' }
  return { t: `Valide jusqu’au ${fmtDate(meta.date_validite)}`, c: '#3B6D11', bg: '#EAF3DE' }
}

function Badge({ children, c, bg }) {
  return (
    <span style={{
      fontSize: 12, fontWeight: 650, borderRadius: 99, padding: '3px 8px',
      color: c, background: bg, whiteSpace: 'nowrap',
    }}>
      {children}
    </span>
  )
}

function uid() {
  return (crypto.randomUUID && crypto.randomUUID()) || `d${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

async function signedUrl(path) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600)
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Ouverture impossible')
  return data.signedUrl
}

export default function Flotte() {
  const auth = useAuth()
  const [vehicules, setVehicules] = useState(null)
  const [lieux, setLieux] = useState([])
  const [err, setErr] = useState(null)
  const [okMsg, setOkMsg] = useState(null)
  const [selId, setSelId] = useState(null)
  const [ajout, setAjout] = useState(false)

  const ok = auth.canAccess?.('stock') || auth.peutGererStock?.()
  const peutEcrire = auth.peutGererStock?.() || auth.peutGererApp?.()

  const reload = useCallback(async () => {
    const [v, l] = await Promise.all([
      supabase.from('plaques_vehicules').select(
        'id,plaque,libelle,actif,notes,marque,modele,schema_carrosserie,dernier_km,carrosserie,documents,created_at',
      ).order('plaque'),
      supabase.from('stock_lieux').select('id,nom,plaque').not('plaque', 'is', null),
    ])
    if (v.error) setErr(v.error.message)
    else setVehicules(v.data || [])
    if (!l.error) setLieux(l.data || [])
  }, [])

  useEffect(() => {
    if (!ok) return
    reload()
  }, [ok, reload])

  if (!ok) return <Navigate to="/app" replace />

  const lieuParPlaque = Object.fromEntries(
    (lieux || []).filter(x => x.plaque).map(x => [String(x.plaque).toUpperCase().replace(/[^A-Z0-9]/g, ''), x]),
  )

  const selection = (vehicules || []).find(v => v.id === selId) || null

  if (selection) {
    return (
      <FicheVehicule
        vehicule={selection}
        lieu={lieuParPlaque[String(selection.plaque || '').toUpperCase().replace(/[^A-Z0-9]/g, '')]}
        peutEcrire={peutEcrire}
        onBack={() => { setSelId(null); setOkMsg(null); setErr(null) }}
        onSaved={async (msg) => {
          setOkMsg(msg || 'Enregistré.')
          await reload()
        }}
        onErr={setErr}
      />
    )
  }

  return (
    <Page
      title="Flotte"
      subtitle="Fiche complète de chaque véhicule : km, documents, carrosserie."
      action={(
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {peutEcrire && <Btn onClick={() => setAjout(true)}>Ajouter un véhicule</Btn>}
          <Link to="/app/stock"><Btn kind="soft">Ouvrir le stock ›</Btn></Link>
        </div>
      )}
    >
      {err && <Flash kind="err">{err}</Flash>}
      {okMsg && <Flash kind="ok">{okMsg}</Flash>}

      {vehicules === null ? <Loading /> : vehicules.length === 0 ? (
        <Empty
          title="Aucun véhicule"
          hint="Ajoutez la première plaque de la flotte."
          action={peutEcrire ? <Btn onClick={() => setAjout(true)}>Ajouter un véhicule</Btn> : null}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {vehicules.map(v => {
            const cle = String(v.plaque || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
            const lieu = lieuParPlaque[cle]
            const marks = Array.isArray(v.carrosserie?.marks) ? v.carrosserie.marks : []
            const docs = v.documents || {}
            const alertes = DOCS.map(d => statutDoc(docs[d.key], d.besoinValidite))
              .filter(s => s.t.startsWith('Manquant') || s.t.startsWith('Expiré') || s.t.startsWith('Expire'))
            return (
              <Card
                key={v.id}
                clickable
                onClick={() => { setSelId(v.id); setErr(null); setOkMsg(null) }}
                style={{ padding: '14px 16px', opacity: v.actif === false ? 0.6 : 1, cursor: 'pointer' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 750, color: 'var(--heading)', letterSpacing: 0.3, fontSize: 16 }}>
                      {v.plaque}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 3 }}>
                      {[v.libelle, v.marque, v.modele].filter(Boolean).join(' · ') || 'Sans libellé'}
                      {lieu ? ` · stock : ${lieu.nom}` : ''}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                      <Badge c="#0E4A5A" bg="rgba(27,176,206,.15)">{fmtKm(v.dernier_km)}</Badge>
                      <Badge
                        c={marks.length ? '#8B1A2B' : '#3B6D11'}
                        bg={marks.length ? '#fce7eb' : '#EAF3DE'}
                      >
                        {marks.length ? `${marks.length} dégât${marks.length > 1 ? 's' : ''}` : 'Carrosserie OK'}
                      </Badge>
                      {alertes.slice(0, 2).map((a, i) => (
                        <Badge key={i} c={a.c} bg={a.bg}>{a.t}</Badge>
                      ))}
                    </div>
                  </div>
                  <Badge
                    c={v.actif === false ? '#7A7470' : '#0E4A5A'}
                    bg={v.actif === false ? 'var(--bg-alt)' : 'rgba(27,176,206,.15)'}
                  >
                    {v.actif === false ? 'Inactif' : 'Actif'}
                  </Badge>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {ajout && (
        <ModalAjout
          onClose={() => setAjout(false)}
          onCreated={async (id) => {
            setAjout(false)
            setOkMsg('Véhicule ajouté.')
            await reload()
            if (id) setSelId(id)
          }}
          onErr={setErr}
        />
      )}
    </Page>
  )
}

function ModalAjout({ onClose, onCreated, onErr }) {
  const [plaque, setPlaque] = useState('')
  const [libelle, setLibelle] = useState('')
  const [schema, setSchema] = useState('')
  const [busy, setBusy] = useState(false)

  async function creer() {
    const p = plaque.trim()
    if (!p) { onErr?.('Indiquez la plaque.'); return }
    setBusy(true)
    const row = {
      plaque: p,
      libelle: libelle.trim() || null,
      actif: true,
      schema_carrosserie: schema || (schemaPourPlaque(p)?.id || null),
      documents: {},
      carrosserie: { marks: [] },
    }
    const { data, error } = await supabase.from('plaques_vehicules').insert(row).select('id').single()
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    onCreated?.(data?.id)
  }

  return (
    <Modal
      title="Ajouter un véhicule"
      onClose={onClose}
      footer={(
        <>
          <Btn kind="soft" onClick={onClose} disabled={busy}>Annuler</Btn>
          <Btn onClick={creer} disabled={busy}>{busy ? 'Création…' : 'Créer'}</Btn>
        </>
      )}
    >
      <F label="Plaque" value={plaque} set={setPlaque} placeholder="2-BNZ-474" required />
      <F label="Libellé" value={libelle} set={setLibelle} placeholder="Ambulance mulet Jemeppe" />
      <Sel label="Schéma carrosserie" value={schema} set={setSchema} options={SCHEMA_OPTS} />
    </Modal>
  )
}

function FicheVehicule({ vehicule, lieu, peutEcrire, onBack, onSaved, onErr }) {
  const [plaque, setPlaque] = useState(vehicule.plaque || '')
  const [libelle, setLibelle] = useState(vehicule.libelle || '')
  const [marque, setMarque] = useState(vehicule.marque || '')
  const [modele, setModele] = useState(vehicule.modele || '')
  const [notes, setNotes] = useState(vehicule.notes || '')
  const [actif, setActif] = useState(vehicule.actif !== false)
  const [schema, setSchema] = useState(vehicule.schema_carrosserie || '')
  const [km, setKm] = useState(vehicule.dernier_km != null ? String(vehicule.dernier_km) : '')
  const [docs, setDocs] = useState(vehicule.documents || {})
  const [hist, setHist] = useState(null)
  const [busy, setBusy] = useState(false)
  const [docBusy, setDocBusy] = useState(null)
  const marks = Array.isArray(vehicule.carrosserie?.marks) ? vehicule.carrosserie.marks : []

  useEffect(() => {
    setPlaque(vehicule.plaque || '')
    setLibelle(vehicule.libelle || '')
    setMarque(vehicule.marque || '')
    setModele(vehicule.modele || '')
    setNotes(vehicule.notes || '')
    setActif(vehicule.actif !== false)
    setSchema(vehicule.schema_carrosserie || '')
    setKm(vehicule.dernier_km != null ? String(vehicule.dernier_km) : '')
    setDocs(vehicule.documents || {})
  }, [vehicule])

  useEffect(() => {
    let cancel = false
    ;(async () => {
      const { data, error } = await supabase.rpc('historique_km_vehicule', {
        p_plaque: vehicule.plaque,
        p_limite: 15,
      })
      if (cancel) return
      if (error) setHist([])
      else setHist(Array.isArray(data?.lignes) ? data.lignes : [])
    })()
    return () => { cancel = true }
  }, [vehicule.plaque, vehicule.dernier_km])

  async function sauverIdentite() {
    if (!peutEcrire) return
    const p = plaque.trim()
    if (!p) { onErr?.('Plaque obligatoire.'); return }
    setBusy(true)
    const patch = {
      plaque: p,
      libelle: libelle.trim() || null,
      marque: marque.trim() || null,
      modele: modele.trim() || null,
      notes: notes.trim() || null,
      actif,
      schema_carrosserie: schema || null,
      dernier_km: km.trim() === '' ? null : Number(String(km).replace(',', '.')),
      documents: docs,
    }
    if (patch.dernier_km != null && !Number.isFinite(patch.dernier_km)) {
      setBusy(false)
      onErr?.('Kilométrage invalide.')
      return
    }
    const { error } = await supabase.from('plaques_vehicules').update(patch).eq('id', vehicule.id)
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    onSaved?.('Fiche véhicule enregistrée.')
  }

  async function uploadDoc(key, file, dateValidite) {
    if (!peutEcrire || !file) return
    if (file.size > 15 * 1024 * 1024) { onErr?.('Document trop lourd (max 15 Mo).'); return }
    if (file.type && !MIME_OK.includes(file.type)) { onErr?.('Format accepté : PDF, JPG ou PNG.'); return }
    setDocBusy(key)
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin'
    const path = `${vehicule.id}/${key}/${uid()}.${ext}`
    const up = await supabase.storage.from(BUCKET).upload(path, file, {
      upsert: false,
      contentType: file.type || undefined,
    })
    if (up.error) { setDocBusy(null); onErr?.(up.error.message); return }
    const prev = docs[key]?.path
    const meta = {
      path,
      nom: file.name,
      mime: file.type || null,
      date_validite: dateValidite || null,
      uploaded_at: new Date().toISOString(),
    }
    const next = { ...docs, [key]: meta }
    const { error } = await supabase.from('plaques_vehicules').update({ documents: next }).eq('id', vehicule.id)
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]).catch(() => {})
      setDocBusy(null)
      onErr?.(error.message)
      return
    }
    if (prev) await supabase.storage.from(BUCKET).remove([prev]).catch(() => {})
    setDocs(next)
    setDocBusy(null)
    onSaved?.('Document enregistré.')
  }

  async function majValidite(key, dateValidite) {
    if (!peutEcrire || !docs[key]?.path) return
    const next = { ...docs, [key]: { ...docs[key], date_validite: dateValidite || null } }
    const { error } = await supabase.from('plaques_vehicules').update({ documents: next }).eq('id', vehicule.id)
    if (error) { onErr?.(error.message); return }
    setDocs(next)
  }

  async function ouvrirDoc(key) {
    const path = docs[key]?.path
    if (!path) return
    try {
      window.open(await signedUrl(path), '_blank', 'noopener')
    } catch (e) {
      onErr?.(e.message)
    }
  }

  async function retirerDoc(key) {
    if (!peutEcrire || !docs[key]?.path) return
    if (!confirm('Retirer ce document ?')) return
    const path = docs[key].path
    const next = { ...docs }
    delete next[key]
    const { error } = await supabase.from('plaques_vehicules').update({ documents: next }).eq('id', vehicule.id)
    if (error) { onErr?.(error.message); return }
    await supabase.storage.from(BUCKET).remove([path]).catch(() => {})
    setDocs(next)
    onSaved?.('Document retiré.')
  }

  const schemaId = schema || vehicule.schema_carrosserie
  const aSchema = aSchemaCarrosserie(plaque, schemaId)

  return (
    <Page
      title={vehicule.plaque}
      subtitle={[vehicule.libelle, lieu ? `Stock : ${lieu.nom}` : null].filter(Boolean).join(' · ') || 'Fiche véhicule'}
      action={<Btn kind="soft" onClick={onBack}>‹ Retour flotte</Btn>}
    >
      {/* Identité */}
      <Card style={{ marginBottom: 14 }}>
        <SectionTitre>Identité</SectionTitre>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <F label="Plaque" value={plaque} set={setPlaque} disabled={!peutEcrire} />
          <F label="Libellé" value={libelle} set={setLibelle} disabled={!peutEcrire} />
          <F label="Marque" value={marque} set={setMarque} disabled={!peutEcrire} placeholder="Ford" />
          <F label="Modèle" value={modele} set={setModele} disabled={!peutEcrire} placeholder="Transit L2H2" />
          <Sel
            label="Schéma carrosserie"
            value={schema}
            set={setSchema}
            options={SCHEMA_OPTS}
            disabled={!peutEcrire}
          />
          <Sel
            label="Statut"
            value={actif ? '1' : '0'}
            set={v => setActif(v === '1')}
            options={[{ v: '1', l: 'Actif' }, { v: '0', l: 'Inactif' }]}
            disabled={!peutEcrire}
          />
        </div>
        <TA label="Notes" value={notes} set={setNotes} rows={2} disabled={!peutEcrire} placeholder="Observations flotte…" />
        {peutEcrire && (
          <Btn onClick={sauverIdentite} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer la fiche'}</Btn>
        )}
      </Card>

      {/* Kilomètres */}
      <Card style={{ marginBottom: 14 }}>
        <SectionTitre>Kilométrage</SectionTitre>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 160px', maxWidth: 240 }}>
            <F label="Dernier km connu" value={km} set={setKm} disabled={!peutEcrire} placeholder="134062" />
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', paddingBottom: 18 }}>
            Mis à jour aussi depuis les relevés mission (départ / retour).
          </div>
        </div>
        {hist === null ? (
          <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>Chargement historique…</div>
        ) : hist.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun relevé mission pour cette plaque.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            {hist.map((h, i) => (
              <div key={i} style={{
                display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap',
                fontSize: 13, padding: '8px 10px', background: 'var(--bg-alt)', borderRadius: 8,
              }}>
                <span style={{ color: 'var(--text)' }}>
                  {h.titre || 'Mission'}
                  {h.date_souhaitee ? ` · ${fmtDate(h.date_souhaitee)}` : ''}
                </span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                  {h.kms_depart != null ? `Départ ${fmtKm(h.kms_depart)}` : ''}
                  {h.kms_depart != null && h.kms_retour != null ? ' → ' : ''}
                  {h.kms_retour != null ? `Retour ${fmtKm(h.kms_retour)}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
        {peutEcrire && (
          <div style={{ marginTop: 10 }}>
            <Btn kind="soft" onClick={sauverIdentite} disabled={busy}>Enregistrer le km</Btn>
          </div>
        )}
      </Card>

      {/* Documents */}
      <Card style={{ marginBottom: 14 }}>
        <SectionTitre>Documents</SectionTitre>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {DOCS.map(d => (
            <DocLigne
              key={d.key}
              def={d}
              meta={docs[d.key]}
              busy={docBusy === d.key}
              peutEcrire={peutEcrire}
              onUpload={(file, dateV) => uploadDoc(d.key, file, dateV)}
              onValidite={dateV => majValidite(d.key, dateV)}
              onOpen={() => ouvrirDoc(d.key)}
              onRemove={() => retirerDoc(d.key)}
            />
          ))}
        </div>
      </Card>

      {/* Carrosserie / dégâts */}
      <Card>
        <SectionTitre>
          Carrosserie
          <span style={{ marginLeft: 8, fontWeight: 500, fontSize: 13, color: 'var(--text-muted)' }}>
            {marks.length
              ? `${marks.length} marque${marks.length > 1 ? 's' : ''} de dégât`
              : 'aucune marque'}
          </span>
        </SectionTitre>
        {!aSchema ? (
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
            Pas de schéma SVG pour ce véhicule.
            {peutEcrire ? ' Choisissez un schéma (ex. Ford Transit L2H2) puis enregistrez.' : ''}
            Les marques se posent aussi pendant le check carrosserie en mission (base / remise).
          </div>
        ) : (
          <>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
              Vue des dégâts connus pour {schemaPourPlaque(plaque, schemaId)?.label || schemaId}.
              Les croix se posent sur le terrain (check carrosserie).
            </div>
            <CarrosserieVue plaque={plaque} schemaForce={schemaId} marks={marks} />
            {marks.length > 0 && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {marks.map(m => (
                  <div key={m.id || `${m.vue}-${m.zoneId}-${m.x}-${m.y}`} style={{ fontSize: 13, color: 'var(--text)' }}>
                    <strong>{m.zoneLabel || m.zoneId}</strong>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {' · '}{m.vue || '—'}
                      {m.ancien ? ' · déjà connu' : ''}
                      {m.photo?.path ? ' · photo' : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Card>
    </Page>
  )
}

function SectionTitre({ children }) {
  return (
    <div style={{ fontWeight: 750, fontSize: 15, color: 'var(--heading)', marginBottom: 12 }}>
      {children}
    </div>
  )
}

function DocLigne({ def, meta, busy, peutEcrire, onUpload, onValidite, onOpen, onRemove }) {
  const [dateV, setDateV] = useState(meta?.date_validite || '')
  useEffect(() => { setDateV(meta?.date_validite || '') }, [meta?.date_validite, meta?.path])
  const st = statutDoc(meta, def.besoinValidite)

  return (
    <div style={{
      padding: '12px 14px', border: '1px solid var(--border)', borderRadius: 12,
      background: '#fff', display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ fontWeight: 650, fontSize: 14 }}>{def.label}</div>
        <Badge c={st.c} bg={st.bg}>{st.t}</Badge>
      </div>
      {meta?.path ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', flex: 1, minWidth: 120 }}>
            {meta.nom || 'Document'}
          </span>
          <Btn kind="soft" onClick={onOpen}>Ouvrir</Btn>
          {peutEcrire && <Btn kind="danger" onClick={onRemove}>Retirer</Btn>}
        </div>
      ) : (
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun fichier déposé.</div>
      )}
      {peutEcrire && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          {def.besoinValidite && (
            <div style={{ flex: '1 1 140px', maxWidth: 200 }}>
              <F
                label="Valide jusqu’au"
                type="date"
                value={dateV}
                set={(v) => {
                  setDateV(v)
                  if (meta?.path) onValidite(v)
                }}
              />
            </div>
          )}
          <label style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '8px 12px', borderRadius: 8, border: '1.5px dashed var(--border)',
            fontSize: 13, fontWeight: 600, color: 'var(--accent)', cursor: 'pointer',
            opacity: busy ? 0.6 : 1, marginBottom: def.besoinValidite ? 10 : 0,
          }}>
            <input
              type="file"
              accept="image/*,application/pdf"
              disabled={busy}
              style={{ display: 'none' }}
              onChange={e => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) onUpload(f, dateV || null)
              }}
            />
            {busy ? 'Envoi…' : (meta?.path ? 'Remplacer le fichier' : 'Déposer PDF / photo')}
          </label>
        </div>
      )}
    </div>
  )
}
