import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Btn } from '@/components/ui'
import { schemaPourPlaque, aSchemaCarrosserie } from './carrosserieSchemas'
import { CarrosserieParSchema } from './CarrosserieSvg'
import { zoneParId, centreZone } from './fordTransitZones'
import { uploadMissionPhoto, PhotoThumb } from './TerrainPhotos'

export { aSchemaCarrosserie, schemaPourPlaque }

function uid() {
  return (crypto.randomUUID && crypto.randomUUID()) || `m${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Check carrosserie : 4 vues, zones SVG → endommagé (croix), photo optionnelle.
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
        const { data, error } = await supabase.rpc('lire_carrosserie_vehicule', { p_plaque: plaque || '' })
        if (error) throw error
        const anciens = Array.isArray(data?.marks) ? data.marks.map(m => ({ ...m, ancien: true })) : []
        const locaux = Array.isArray(snapshot?.marks)
          ? snapshot.marks.filter(m => !m.ancien)
          : []
        const ids = new Set(locaux.map(m => m.id))
        // Prefer zoneId keys: locaux override anciens same zone
        const byZone = new Map()
        for (const a of anciens) {
          const key = a.zoneId || a.id
          byZone.set(key, a)
        }
        for (const l of locaux) {
          const key = l.zoneId || l.id
          byZone.set(key, { ...byZone.get(key), ...l, ancien: false })
        }
        if (!cancel) {
          setMarks([...byZone.values()].filter(m => m.zoneId || (m.x != null && m.y != null)))
          if (snapshot?.confirme) setConfirme(true)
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
  }, [plaque, schema?.id, souhaitId])

  if (!schema) return null

  async function persist(nextMarks, confirmeOui = confirme) {
    setSaving(true); setErr(null)
    try {
      const pourFlotte = nextMarks.map(({ ancien, ...rest }) => rest)
      const { data, error } = await supabase.rpc('sauver_carrosserie_vehicule', {
        p_plaque: plaque,
        p_marks: pourFlotte,
        p_souhait: souhaitId || null,
      })
      if (error || data?.ok === false) throw new Error(error?.message || data?.error || 'Enregistrement impossible')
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

  function toggleZone({ vue, zone, mark }) {
    if (disabled) return
    if (mark && !mark.ancien) {
      // Retirer un dégât posé pendant cette mission (les anciens restent tant qu’on ne les « lève » pas)
      const next = marks.filter(m => m.id !== mark.id)
      setMarks(next)
      persist(next, confirme)
      return
    }
    if (mark?.ancien) {
      // Lever un ancien dégât : on le retire de la flotte
      const next = marks.filter(m => m.zoneId !== zone.id)
      setMarks(next)
      persist(next, true)
      return
    }
    const c = centreZone(zone)
    const mk = {
      id: uid(),
      vue,
      zoneId: zone.id,
      zoneLabel: zone.label,
      x: Math.round(c.x * 1000) / 1000,
      y: Math.round(c.y * 1000) / 1000,
      endommage: true,
      at: new Date().toISOString(),
      moment,
      ancien: false,
      photo: null,
    }
    const next = [...marks.filter(m => m.zoneId !== zone.id), mk]
    setMarks(next)
    persist(next, true)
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
      const meta = await uploadMissionPhoto(souhaitId, vecteurId, `carrosserie/${mark.zoneId || mark.id}`, file)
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

  const endommages = marks.filter(m => m.zoneId || m.endommage)
  const nbNouveaux = endommages.filter(m => !m.ancien).length
  const nbAnciens = endommages.filter(m => m.ancien).length

  return (
    <div>
      <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.45 }}>
        Touchez une <strong>zone</strong> (panneaux hachurés, vitres, phares…) pour la marquer endommagée (croix).
        Retouchez pour annuler. Photo optionnelle ci-dessous.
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
          onToggleZone={toggleZone}
          disabled={disabled || saving}
        />
      )}

      {endommages.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8, fontSize: 14 }}>
            Zones endommagées ({endommages.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {endommages.map(m => {
              const info = m.zoneId ? zoneParId(m.zoneId) : null
              const titre = info
                ? `${info.vueLabel} — ${info.zone.label}`
                : (m.zoneLabel || 'Dégât')
              return (
                <div key={m.id} className="ha-carros-degat-row"
                  style={{
                    display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap',
                    padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10, background: '#fff',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <div style={{ fontWeight: 650, fontSize: 14, color: 'var(--text)' }}>
                      {titre}
                      {m.ancien ? <span style={{ marginLeft: 6, fontSize: 12, color: '#8B1A2B' }}>déjà connu</span> : null}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>Croix posée · zone endommagée</div>
                  </div>
                  {m.photo?.path ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                      <PhotoThumb meta={m.photo} />
                      {!disabled && (
                        <button type="button" onClick={() => retirerPhoto(m)}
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
                      opacity: photoBusy === m.id ? 0.6 : 1,
                    }}>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={disabled || !!photoBusy || !vecteurId}
                        style={{ display: 'none' }}
                        onChange={e => {
                          const f = e.target.files?.[0]
                          e.target.value = ''
                          if (f) photoZone(m, f)
                        }}
                      />
                      {photoBusy === m.id ? 'Envoi…' : '📷 Photo (optionnel)'}
                    </label>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' }}>
        {!confirme && (
          <Btn disabled={disabled || saving} onClick={confirmerSansDegat}>
            {endommages.length ? 'Valider le contrôle' : 'Aucun dégât — valider'}
          </Btn>
        )}
        {confirme && (
          <span style={{ fontSize: 13, color: '#3B6D11', fontWeight: 600 }}>
            ✓ Contrôle {moment === 'retour' ? 'retour' : 'départ'} enregistré
            {nbNouveaux ? ` · ${nbNouveaux} nouveau${nbNouveaux > 1 ? 'x' : ''}` : ''}
            {nbAnciens ? ` · ${nbAnciens} déjà connu${nbAnciens > 1 ? 's' : ''}` : ''}
          </span>
        )}
        {saving && <span style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>Enregistrement…</span>}
      </div>
      {err && <div style={{ fontSize: 13, color: '#A32D2D', marginTop: 8 }}>{err}</div>}
    </div>
  )
}

/** Vue lecture seule. */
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
