import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Btn } from '@/components/ui'
import { schemaPourPlaque, aSchemaCarrosserie } from './carrosserieSchemas'
import { CarrosserieParSchema } from './CarrosserieSvg'

export { aSchemaCarrosserie, schemaPourPlaque }

function uid() {
  return (crypto.randomUUID && crypto.randomUUID()) || `m${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Check carrosserie SVG : charge les dégâts connus de la plaque,
 * permet d’ajouter des croix, persiste sur la flotte + snapshot mission.
 */
export default function CheckCarrosserie({
  plaque,
  schemaForce,
  souhaitId,
  snapshot,          // marks déjà enregistrés sur cette mission (départ / retour)
  onSnapshot,        // (marks) => void — snapshot local mission
  disabled,
  moment = 'depart', // 'depart' | 'retour'
  optionnel = false,
}) {
  const schema = schemaPourPlaque(plaque, schemaForce)
  const [marks, setMarks] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const [confirme, setConfirme] = useState(!!snapshot?.confirme)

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
        // Fusion : anciens de la flotte + nouveaux de cette session (sans doublons id)
        const ids = new Set(locaux.map(m => m.id))
        const fusion = [
          ...anciens.filter(a => !ids.has(a.id)),
          ...locaux,
        ]
        if (!cancel) {
          setMarks(fusion)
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

  function addMark({ vue, x, y }) {
    if (disabled) return
    const mk = {
      id: uid(),
      vue: vue || 'planche',
      x: Math.round(Number(x) * 1000) / 1000,
      y: Math.round(Number(y) * 1000) / 1000,
      at: new Date().toISOString(),
      moment,
      ancien: false,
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

  const nbNouveaux = marks.filter(m => !m.ancien).length
  const nbAnciens = marks.filter(m => m.ancien).length

  return (
    <div>
      <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.45 }}>
        {moment === 'retour'
          ? 'Contrôle retour : touchez le plan pour poser une croix sur tout nouveau dégât. Les marques déjà connues restent affichées.'
          : 'Touchez le plan (votre dessin Transit) pour poser une croix sur chaque dégât. Les marques déjà enregistrées sur ce véhicule sont reprises.'}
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
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' }}>
        <Btn kind="soft" disabled={disabled || saving || !marks.some(m => !m.ancien)} onClick={undoLast}>
          Annuler la dernière croix
        </Btn>
        {!confirme && (
          <Btn disabled={disabled || saving} onClick={confirmerSansDegat}>
            {nbAnciens || nbNouveaux ? 'Valider le contrôle' : 'Aucun nouveau dégât — valider'}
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

/** Vue lecture seule des croix (pendant / après mission). */
export function CarrosserieVue({ plaque, schemaForce, marks }) {
  const schema = schemaPourPlaque(plaque, schemaForce || marks?.[0]?.schema)
  if (!schema) return null
  return (
    <div>
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 6 }}>
        Dégâts carrosserie ({schema.label}) — les croix restent visibles.
      </div>
      <CarrosserieParSchema schemaId={schema.id} marks={marks || []} disabled />
    </div>
  )
}
