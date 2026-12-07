import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Btn } from '@/components/ui'
import { schemaPourPlaque, aSchemaCarrosserie } from './carrosserieSchemas'
import { CarrosserieParSchema } from './CarrosserieSvg'
import { uploadMissionPhoto, PhotoThumb } from './TerrainPhotos'

export { aSchemaCarrosserie, schemaPourPlaque }

const VUE_LABEL = {
  gauche: 'Côté gauche',
  droit: 'Côté droit',
  avant: 'Avant',
  arriere: 'Arrière',
}

function uid() {
  return (crypto.randomUUID && crypto.randomUUID()) || `m${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Check carrosserie : SVG fournis (zones .zone), photo optionnelle.
 */
export default function CheckCarrosserie({
  plaque,
  schemaForce,
  souhaitId,
  vecteurId,
  snapshot,
  onSnapshot,
  disabled,
  moment = 'depart',
  optionnel = false,
}) {
  const schema = schemaPourPlaque(plaque, schemaForce)
  const [marks, setMarks] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const [confirme, setConfirme] = useState(!!snapshot?.confirme)
  const [photoBusy, setPhotoBusy] = useState(null)

  useEffect(() => {
    let cancel = false
    async function load() {
      setLoading(true); setErr(null)
      try {
        // Formation : pas de mémoire flotte — uniquement le snapshot de la session.
        let anciens = []
        if (!optionnel) {
          const { data, error } = await supabase.rpc('lire_carrosserie_vehicule', { p_plaque: plaque || '' })
          if (error) throw error
          anciens = Array.isArray(data?.marks) ? data.marks.map(m => ({ ...m, ancien: true })) : []
        }
        const locaux = Array.isArray(snapshot?.marks)
          ? snapshot.marks.filter(m => !m.ancien)
          : []
        // Plusieurs croix possibles par zone — clé = id, sinon vue+zone+x+y
        function markKey(m) {
          if (m.id) return String(m.id)
          const xy = (m.x != null && m.y != null) ? `:${m.x}:${m.y}` : ''
          return `${m.vue || ''}:${m.zoneId || ''}${xy}`
        }
        const byId = new Map()
        for (const a of anciens) {
          if (!a.zoneId) continue
          byId.set(markKey(a), a)
        }
        for (const l of locaux) {
          if (!l.zoneId) continue
          const k = markKey(l)
          byId.set(k, { ...byId.get(k), ...l, ancien: false })
        }
        if (!cancel) {
          setMarks([...byId.values()])
          if (snapshot?.confirme) setConfirme(true)
          else if (optionnel) setConfirme(!!snapshot?.confirme)
        }
      } catch (e) {
        if (!cancel) setErr(e.message || 'Chargement carrosserie impossible.')
      } finally {
        if (!cancel) setLoading(false)
      }
    }
    if (schema) load()
    else setLoading(false)
    return () => { cancel = true }
  }, [plaque, schema?.id, souhaitId, optionnel])

  if (!schema) return null

  async function persist(nextMarks, confirmeOui = confirme) {
    setSaving(true); setErr(null)
    try {
      // Formation : ne pas polluer la mémoire flotte du véhicule (réparations / dégâts réels).
      if (!optionnel) {
        const pourFlotte = nextMarks.map(({ ancien, ...rest }) => rest)
        const { data, error } = await supabase.rpc('sauver_carrosserie_vehicule', {
          p_plaque: plaque,
          p_marks: pourFlotte,
          p_souhait: souhaitId || null,
        })
        if (error || data?.ok === false) throw new Error(error?.message || data?.error || 'Enregistrement impossible')
        const nouveaux = nextMarks.filter(m => m && !m.ancien)
        if (souhaitId && nouveaux.length > 0) {
          await supabase.rpc('notifier_carrosserie_degat', {
            p_souhait: souhaitId,
            p_moment: moment === 'retour' ? 'retour' : 'depart',
            p_plaque: plaque || '',
            p_nb: nouveaux.length,
          })
        }
      }
      const snap = {
        schema: schema.id,
        marks: nextMarks,
        confirme: confirmeOui,
        moment,
        at: new Date().toISOString(),
      }
      onSnapshot?.(snap)
      setConfirme(confirmeOui)
    } catch (e) {
      setErr(e.message || 'Enregistrement impossible.')
    } finally {
      setSaving(false)
    }
  }

  async function effacerDegatsConnus() {
    if (optionnel || disabled) return
    const next = marks.filter(m => !m.ancien)
    setMarks(next)
    await persist(next, confirme)
  }

  function addMark({ vue, zoneId, zoneLabel, x, y }) {
    if (disabled || !zoneId || x == null || y == null) return
    // Clic très près d’une croix existante (même vue) → la retirer
    const proche = marks.find(m => {
      if (m.vue !== vue || m.x == null || m.y == null) return false
      const dx = m.x - x
      const dy = m.y - y
      return (dx * dx + dy * dy) < (0.04 * 0.04)
    })
    if (proche && !proche.ancien) {
      const next = marks.filter(m => m.id !== proche.id)
      setMarks(next)
      persist(next, true)
      return
    }
    const mk = {
      id: uid(),
      vue,
      zoneId,
      zoneLabel: zoneLabel || zoneId,
      x,
      y,
      endommage: true,
      at: new Date().toISOString(),
      moment,
      ancien: false,
      photo: null,
    }
    const next = [...marks, mk]
    setMarks(next)
    persist(next, true)
  }

  function undoLast() {
    const idx = [...marks].map((m, i) => ({ m, i })).reverse().find(x => !x.m.ancien)?.i
    if (idx == null) return
    const next = marks.filter((_, i) => i !== idx)
    setMarks(next)
    persist(next, confirme)
  }

  async function confirmerSansDegat() {
    setConfirme(true)
    await persist(marks, true)
  }

  async function photoZone(mark, file) {
    if (!file || !souhaitId || !vecteurId) {
      setErr('Photo impossible : véhicule non sélectionné.')
      return
    }
    setPhotoBusy(mark.id); setErr(null)
    try {
      const meta = await uploadMissionPhoto(souhaitId, vecteurId, `carrosserie/${mark.vue}_${mark.zoneId}`, file)
      const next = marks.map(m => m.id === mark.id ? { ...m, photo: meta, ancien: false } : m)
      setMarks(next)
      await persist(next, true)
    } catch (e) {
      setErr(e.message || 'Photo impossible.')
    } finally {
      setPhotoBusy(null)
    }
  }

  async function retirerPhoto(mark) {
    const next = marks.map(m => m.id === mark.id ? { ...m, photo: null, ancien: false } : m)
    setMarks(next)
    await persist(next, confirme)
  }

  const endommages = marks.filter(m => m.zoneId)
  const nbNouveaux = endommages.filter(m => !m.ancien).length
  const nbAnciens = endommages.filter(m => m.ancien).length

  // Une ligne par zone (plusieurs croix possibles)
  const parZone = []
  const seen = new Map()
  for (const m of endommages) {
    const key = `${m.vue}:${m.zoneId}`
    if (!seen.has(key)) {
      const row = { key, vue: m.vue, zoneId: m.zoneId, zoneLabel: m.zoneLabel, marks: [], photo: null, ancien: true }
      seen.set(key, row)
      parZone.push(row)
    }
    const row = seen.get(key)
    row.marks.push(m)
    if (!m.ancien) row.ancien = false
    if (m.photo?.path && !row.photo) row.photo = m.photo
  }

  return (
    <div>
      <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.45 }}>
        Touchez une zone du SVG : une <strong>croix</strong> se pose à l’endroit du clic, rattachée à cette zone.
        Recliquez près d’une croix pour la retirer. Photo optionnelle par zone.
        {' '}Schéma : <strong>{schema.label}</strong>
        {plaque ? <> · {plaque}</> : null}
        {optionnel ? ' (formation : facultatif).' : '.'}
      </div>
      {loading ? (
        <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>Chargement du schéma…</div>
      ) : (
        <CarrosserieParSchema
          schemaId={schema.id}
          marks={marks}
          onAddMark={addMark}
          disabled={disabled || saving}
        />
      )}

      {parZone.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8, fontSize: 14 }}>
            Zones avec dégât ({parZone.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {parZone.map(z => {
              const titre = `${VUE_LABEL[z.vue] || z.vue || '—'} — ${z.zoneLabel || z.zoneId}`
              const n = z.marks.length
              const photoMark = z.marks.find(m => m.photo?.path) || z.marks[0]
              return (
                <div key={z.key}
                  style={{
                    display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap',
                    padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10, background: '#fff',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <div style={{ fontWeight: 650, fontSize: 14, color: 'var(--text)' }}>
                      {titre}
                      {z.ancien ? <span style={{ marginLeft: 6, fontSize: 12, color: '#8B1A2B' }}>déjà connu</span> : null}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      {n} croix
                    </div>
                  </div>
                  {photoMark?.photo?.path ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                      <PhotoThumb meta={photoMark.photo} />
                      {!disabled && (
                        <button type="button" onClick={() => retirerPhoto(photoMark)}
                          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 12.5, cursor: 'pointer', padding: 0 }}>
                          Retirer la photo
                        </button>
                      )}
                    </div>
                  ) : (
                    <label style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '8px 12px', borderRadius: 8, border: '1.5px dashed var(--border)',
                      fontSize: 13, fontWeight: 600, color: 'var(--accent)', cursor: disabled ? 'default' : 'pointer',
                      opacity: photoBusy === photoMark?.id ? 0.6 : 1,
                    }}>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={disabled || !!photoBusy || !vecteurId || !photoMark}
                        style={{ display: 'none' }}
                        onChange={e => {
                          const f = e.target.files?.[0]
                          e.target.value = ''
                          if (f && photoMark) photoZone(photoMark, f)
                        }}
                      />
                      {photoBusy === photoMark?.id ? 'Envoi…' : '📷 Photo (optionnel)'}
                    </label>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' }}>
        <Btn kind="soft" disabled={disabled || saving || !marks.some(m => !m.ancien)} onClick={undoLast}>
          Annuler la dernière croix
        </Btn>
        {!optionnel && nbAnciens > 0 && (
          <Btn kind="soft" disabled={disabled || saving} onClick={effacerDegatsConnus}>
            Effacer les dégâts connus (réparés)
          </Btn>
        )}
        {!confirme && (
          <Btn disabled={disabled || saving} onClick={confirmerSansDegat}>
            {endommages.length ? 'Valider le contrôle' : 'Aucun dégât — valider'}
          </Btn>
        )}
        {confirme && (
          <span style={{ fontSize: 13, color: '#3B6D11', fontWeight: 600 }}>
            ✓ Contrôle {moment === 'retour' ? 'retour' : 'départ'} enregistré
            {nbNouveaux ? ` · ${nbNouveaux} croix` : ''}
            {nbAnciens ? ` · dont anciennes` : ''}
          </span>
        )}
        {saving && <span style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>Enregistrement…</span>}
      </div>
      {err && <div style={{ fontSize: 13, color: '#A32D2D', marginTop: 8 }}>{err}</div>}
    </div>
  )
}

export function CarrosserieVue({ plaque, schemaForce, marks }) {
  const schema = schemaPourPlaque(plaque, schemaForce || marks?.[0]?.schema)
  if (!schema) return null
  return (
    <div>
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 6 }}>
        Dégâts carrosserie ({schema.label}) — zones marquées.
      </div>
      <CarrosserieParSchema schemaId={schema.id} marks={marks || []} disabled />
    </div>
  )
}
