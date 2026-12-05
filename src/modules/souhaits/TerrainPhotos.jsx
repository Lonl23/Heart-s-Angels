import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Btn, inp } from '@/components/ui'

export const COTES = [
  { id:'avant',   l:'Avant' },
  { id:'arriere', l:'Arrière' },
  { id:'gauche',  l:'Côté gauche' },
  { id:'droit',   l:'Côté droit' },
]

export async function compressImage(file) {
  try {
    const bmp = await createImageBitmap(file)
    const max = 1600
    let w = bmp.width, h = bmp.height
    if (w > max || h > max) { const r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r) }
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    c.getContext('2d').drawImage(bmp, 0, 0, w, h)
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.82))
    bmp.close?.()
    return blob || file
  } catch {
    return file
  }
}

const urlCache = new Map()
const SIGNED_TTL_S = 7 * 24 * 3600
const CACHE_TTL_MS = 6 * 24 * 3600 * 1000

export async function signedPhoto(path) {
  if (!path) return null
  const hit = urlCache.get(path)
  if (hit && hit.exp > Date.now()) return hit.url
  const { data } = await supabase.storage.from('mission-photos').createSignedUrl(path, SIGNED_TTL_S)
  const url = data?.signedUrl || null
  if (url) urlCache.set(path, { url, exp: Date.now() + CACHE_TTL_MS })
  return url
}

export function nbDegats(meta) {
  return (meta?.marks || []).length
}

export function aDesPhotosCotes(coins) {
  return COTES.some(c => !!coins?.[c.id]?.path)
}

/** Image autonome pour un document A4 (data URL). Repli : URL signée. */
export async function photoDataUrl(path) {
  const url = await signedPhoto(path)
  if (!url) return null
  try {
    const res = await fetch(url)
    if (!res.ok) return url
    const blob = await res.blob()
    return await new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result)
      r.onerror = reject
      r.readAsDataURL(blob)
    })
  } catch {
    return url
  }
}

export async function uploadMissionPhoto(souhaitId, vecteurId, slot, file) {
  const blob = await compressImage(file)
  const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
  const path = `${souhaitId}/${vecteurId}/${slot}/${id}.jpg`
  const { error } = await supabase.storage.from('mission-photos').upload(path, blob, {
    contentType: 'image/jpeg', upsert: false,
  })
  if (error) throw error
  return { id, path, marks: [], note: '', at: new Date().toISOString() }
}

export function PhotoMarks({ marks, onPointer }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="ha-photo-svg"
      onPointerDown={onPointer} onPointerMove={onPointer} onPointerUp={onPointer}>
      {(marks || []).map((mk, i) => mk.type === 'rect'
        ? <rect key={i} x={mk.x * 100} y={mk.y * 100} width={mk.w * 100} height={mk.h * 100}
            fill="rgba(200,67,90,.22)" stroke="#C8435A" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
        : <g key={i}>
            <circle cx={mk.x * 100} cy={mk.y * 100} r="2.2" fill="#C8435A" stroke="#fff" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
          </g>
      )}
    </svg>
  )
}

export function PhotoThumb({ meta, onOpen, onAnnotate }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { signedPhoto(meta?.path).then(setUrl) }, [meta?.path])
  if (!meta?.path) return null
  const n = nbDegats(meta)
  return (
    <button type="button" className="ha-photo-thumb" onClick={() => (onAnnotate || onOpen)?.(meta)}>
      {url ? <img src={url} alt="" /> : <div className="ha-photo-ph" />}
      <PhotoMarks marks={meta.marks} />
      {n > 0 && <span className="ha-photo-badge">{n} dégât{n > 1 ? 's' : ''}</span>}
    </button>
  )
}

export function PhotoViewer({ meta, titre, onClose }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { signedPhoto(meta?.path).then(setUrl) }, [meta?.path])
  if (!meta?.path) return null
  const n = nbDegats(meta)
  return (
    <div className="ha-annot-scrim" onClick={onClose}>
      <div className="ha-annot" onClick={e => e.stopPropagation()}>
        <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>
          {titre || 'Photo véhicule'}
          {n > 0 ? ` · ${n} dégât${n > 1 ? 's' : ''}` : ''}
        </div>
        <div className="ha-annot-img">
          {url && <img src={url} alt="" draggable={false} />}
          <PhotoMarks marks={meta.marks} />
        </div>
        {meta.note && (
          <div style={{ fontSize: 13.5, color: 'var(--text-2)', marginTop: 10 }}>{meta.note}</div>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <Btn kind="soft" onClick={onClose}>Fermer</Btn>
        </div>
      </div>
    </div>
  )
}

export function PhotoAnnotator({ meta, onSave, onClose }) {
  const [url, setUrl] = useState(null)
  const [marks, setMarks] = useState(meta.marks || [])
  const [note, setNote] = useState(meta.note || '')
  const [tool, setTool] = useState('point')
  const [draft, setDraft] = useState(null)
  const box = useRef(null)

  useEffect(() => { signedPhoto(meta.path).then(setUrl) }, [meta.path])

  function rel(e) {
    const r = box.current.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    return { x, y }
  }
  function onPointer(e) {
    if (!box.current) return
    if (e.type === 'pointerdown') {
      e.currentTarget.setPointerCapture?.(e.pointerId)
      const p = rel(e)
      if (tool === 'point') {
        setMarks(m => [...m, { type:'point', x:p.x, y:p.y }])
      } else {
        setDraft({ type:'rect', x:p.x, y:p.y, w:0, h:0, ox:p.x, oy:p.y })
      }
    } else if (e.type === 'pointermove' && draft) {
      const p = rel(e)
      const x = Math.min(draft.ox, p.x), y = Math.min(draft.oy, p.y)
      setDraft({ ...draft, x, y, w: Math.abs(p.x - draft.ox), h: Math.abs(p.y - draft.oy) })
    } else if (e.type === 'pointerup' && draft) {
      if (draft.w > 0.02 && draft.h > 0.02) setMarks(m => [...m, { type:'rect', x:draft.x, y:draft.y, w:draft.w, h:draft.h }])
      setDraft(null)
    }
  }

  const shown = draft ? [...marks, draft] : marks

  return (
    <div className="ha-annot-scrim" onClick={onClose}>
      <div className="ha-annot" onClick={e => e.stopPropagation()}>
        <div style={{ fontWeight:700, color:'var(--heading)', marginBottom:8 }}>Marquer un dégât</div>
        <p style={{ fontSize:13, color:'var(--text-muted)', margin:'0 0 10px' }}>
          Touchez la photo pour poser un point, ou dessinez un cadre autour de la zone abîmée.
        </p>
        <div style={{ display:'flex', gap:8, marginBottom:10 }}>
          <button type="button" className={'ha-tab-like' + (tool==='point'?' is-on':'')} onClick={()=>setTool('point')}>Point</button>
          <button type="button" className={'ha-tab-like' + (tool==='zone'?' is-on':'')} onClick={()=>setTool('zone')}>Zone</button>
          <button type="button" className="ha-tab-like" onClick={()=>setMarks(m => m.slice(0,-1))} disabled={!marks.length}>Annuler le dernier</button>
        </div>
        <div ref={box} className="ha-annot-img" style={{ touchAction:'none' }}>
          {url && <img src={url} alt="" draggable={false} />}
          <PhotoMarks marks={shown} onPointer={onPointer} />
        </div>
        <label style={{ display:'block', fontSize:12, color:'var(--text-muted)', margin:'10px 0 4px' }}>Précision (optionnel)</label>
        <input value={note} onChange={e=>setNote(e.target.value)} placeholder="Ex. : rayure portière avant droite" style={inp} />
        <div style={{ display:'flex', gap:8, marginTop:12, flexWrap:'wrap' }}>
          <Btn onClick={()=>onSave({ ...meta, marks, note })}>Enregistrer</Btn>
          <Btn kind="soft" onClick={()=>onSave({ ...meta, marks:[], note:'' })}>Aucun dégât</Btn>
          <Btn kind="soft" onClick={onClose}>Fermer</Btn>
        </div>
      </div>
    </div>
  )
}

export function CoinPhotos({ coins, onCapture, onAnnotate, onDelete, disabled, hint }) {
  const [vue, setVue] = useState(null)
  return (
    <div>
      <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:10 }}>
        {hint || 'Photographiez les 4 côtés du véhicule. S\'il y a un dégât, marquez-le sur la photo — les marques restent visibles ensuite.'}
      </div>
      <div className="ha-coins">
        {COTES.map(c => {
          const meta = coins?.[c.id]
          return (
            <div key={c.id} className="ha-coin">
              <div className="ha-coin-label">{c.l}</div>
              {meta?.path
                ? <PhotoThumb
                    meta={meta}
                    onAnnotate={disabled ? undefined : () => onAnnotate?.(c.id, meta)}
                    onOpen={() => setVue({ meta, titre: c.l })}
                  />
                : (
                  <label className="ha-coin-empty">
                    <input type="file" accept="image/*" capture="environment" disabled={disabled}
                      onChange={e => { const f = e.target.files?.[0]; e.target.value=''; if (f) onCapture(c.id, f) }} />
                    <span>📷 Prendre</span>
                  </label>
                )}
              {meta?.path && (
                <div className="ha-coin-actions">
                  <label className="ha-coin-replace">
                    <input type="file" accept="image/*" capture="environment" disabled={disabled}
                      onChange={e => { const f = e.target.files?.[0]; e.target.value=''; if (f) onCapture(c.id, f) }} />
                    Reprendre
                  </label>
                  {onDelete && (
                    <button type="button" className="ha-coin-delete" disabled={disabled}
                      onClick={() => onDelete(c.id)}>
                      Supprimer
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {vue && <PhotoViewer meta={vue.meta} titre={vue.titre} onClose={() => setVue(null)} />}
    </div>
  )
}

/** Plein justifié : photo ticket/pompe, ou carte essence ASBL utilisée (pas de photo). */
export function pleinCarburantOk(meta) {
  return !!(meta?.path || meta?.carte_essence)
}

/** Labels principaux (quarts). Chaque quart est aussi coupé en 2 → pas de ⅛. */
const JAUGE_LABELS = [
  { f: 0, l: '0' },
  { f: 0.25, l: '¼' },
  { f: 0.5, l: '½' },
  { f: 0.75, l: '¾' },
  { f: 1, l: '1' },
]
const JAUGE_PAS = 8 // 0, ⅛, ¼, ⅜, ½, ⅝, ¾, ⅞, 1
const JAUGE_CRANS = Array.from({ length: JAUGE_PAS + 1 }, (_, i) => i / JAUGE_PAS)

function fractionEssence(v) {
  if (v == null || v === '') return null
  const n = Number(String(v).replace(',', '.'))
  if (!Number.isFinite(n)) return null
  return Math.max(0, Math.min(1, n / 100))
}

function pctDepuisFraction(f) {
  const pct = Math.round(f * 1000) / 10 // 0, 12.5, 25…
  return Number.isInteger(pct) ? String(pct) : String(pct)
}

function libellePct(frac) {
  if (frac == null) return '—'
  const pct = Math.round(frac * 1000) / 10
  return Number.isInteger(pct) ? `${pct} %` : `${pct} %`
}

/**
 * Jauge d’essence : 0 → 1, quarts labellés, chaque quart divisé en 2 (⅛).
 * Clic / glisser accroche au cran le plus proche.
 */
export function JaugeEssence({ value, onChange, disabled, label = 'Essence' }) {
  const trackRef = useRef(null)
  const dragging = useRef(false)
  const frac = fractionEssence(value)
  const pctAffiche = libellePct(frac)

  function poserFraction(f) {
    if (!onChange) return
    const snapped = Math.round(Math.max(0, Math.min(1, f)) * JAUGE_PAS) / JAUGE_PAS
    onChange(pctDepuisFraction(snapped))
  }

  function appliquerDepuisClientX(clientX) {
    const el = trackRef.current
    if (!el || disabled || !onChange) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    poserFraction((clientX - rect.left) / rect.width)
  }

  function onPointerDown(e) {
    if (disabled) return
    dragging.current = true
    e.currentTarget.setPointerCapture?.(e.pointerId)
    appliquerDepuisClientX(e.clientX)
  }
  function onPointerMove(e) {
    if (!dragging.current) return
    appliquerDepuisClientX(e.clientX)
  }
  function onPointerUp() {
    dragging.current = false
  }

  const fill = frac == null ? 0 : frac
  const couleur = fill >= 0.75 ? '#3B6D11' : fill >= 0.5 ? '#8A6116' : fill >= 0.25 ? '#BA7517' : '#A32D2D'
  const step = 1 / JAUGE_PAS

  return (
    <div style={{ width: '100%', maxWidth: 420, opacity: disabled ? 0.55 : 1 }}>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
        marginBottom: 8, gap: 10,
      }}>
        <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</label>
        <span style={{ fontSize: 15, fontWeight: 800, color: frac == null ? 'var(--text-muted)' : couleur }}>
          {pctAffiche}
        </span>
      </div>
      <div
        ref={trackRef}
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={frac == null ? undefined : Math.round(frac * 1000) / 10}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={e => {
          if (disabled || !onChange) return
          const cur = frac == null ? 0.5 : frac
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault()
            poserFraction(cur + step)
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault()
            poserFraction(cur - step)
          }
        }}
        style={{
          position: 'relative', height: 44, borderRadius: 12,
          border: '1.5px solid var(--border)', background: 'var(--card)',
          cursor: disabled ? 'default' : 'pointer', touchAction: 'none',
          userSelect: 'none', overflow: 'hidden',
          boxShadow: 'inset 0 1px 2px rgba(15, 23, 22, 0.06)',
        }}
      >
        <div
          aria-hidden
          style={{
            position: 'absolute', left: 0, top: 0, bottom: 0,
            width: `${fill * 100}%`,
            background: `linear-gradient(90deg, ${couleur}cc, ${couleur})`,
            transition: dragging.current ? 'none' : 'width 120ms ease-out',
            pointerEvents: 'none',
          }}
        />
        {/* Crans : quarts (forts) + demis-quarts (légers) */}
        {JAUGE_CRANS.filter(f => f > 0 && f < 1).map(f => {
          const major = Number.isInteger(f * 4)
          return (
            <div
              key={f}
              aria-hidden
              style={{
                position: 'absolute',
                top: major ? 4 : 10,
                bottom: major ? 4 : 10,
                left: `${f * 100}%`,
                width: major ? 1.5 : 1,
                marginLeft: major ? -0.75 : -0.5,
                background: major ? 'rgba(15, 23, 22, 0.22)' : 'rgba(15, 23, 22, 0.12)',
                pointerEvents: 'none',
              }}
            />
          )
        })}
        {frac != null && (
          <div
            aria-hidden
            style={{
              position: 'absolute', top: 4, bottom: 4,
              left: `calc(${fill * 100}% - 7px)`,
              width: 14, borderRadius: 8,
              background: '#fff', border: `2px solid ${couleur}`,
              boxShadow: '0 1px 3px rgba(15,23,22,0.2)',
              pointerEvents: 'none',
            }}
          />
        )}
      </div>
      <div style={{
        display: 'flex', justifyContent: 'space-between', marginTop: 6,
        fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)',
      }}>
        {JAUGE_LABELS.map(r => (
          <button
            key={r.f}
            type="button"
            disabled={disabled}
            onClick={() => onChange?.(pctDepuisFraction(r.f))}
            style={{
              background: 'none', border: 'none', padding: '4px 2px', minWidth: 28,
              font: 'inherit', fontWeight: 700, color: 'inherit',
              cursor: disabled ? 'default' : 'pointer',
            }}
          >
            {r.l}
          </button>
        ))}
      </div>
      {!disabled && frac == null && (
        <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '4px 0 0' }}>
          Touchez la jauge (0 · ⅛ · ¼ · … · 1) — chaque quart est coupé en deux.
        </p>
      )}
    </div>
  )
}

export function TicketPhoto({ meta, onCapture, onMontant, disabled, hint, label }) {
  const [url, setUrl] = useState(null)
  const [montant, setMontant] = useState(meta?.montant != null ? String(meta.montant) : '')
  const [busyMontant, setBusyMontant] = useState(false)
  useEffect(() => { signedPhoto(meta?.path).then(setUrl) }, [meta?.path])
  useEffect(() => {
    setMontant(meta?.montant != null && meta?.montant !== '' ? String(meta.montant) : '')
  }, [meta?.montant, meta?.path])

  async function sauverMontant() {
    if (!onMontant || disabled) return
    const n = Number(String(montant).replace(',', '.'))
    if (!Number.isFinite(n) || n < 0) return
    setBusyMontant(true)
    try {
      await onMontant(n)
    } finally {
      setBusyMontant(false)
    }
  }

  return (
    <div>
      <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:10 }}>
        {hint || 'Photographiez le ticket de caisse du carburant (plein ou appoint).'}
      </div>
      {meta?.path
        ? (
          <div style={{ maxWidth: 320 }}>
            <PhotoThumb meta={meta} onOpen={() => url && window.open(url, '_blank', 'noopener')} />
            {url && (
              <a href={url} target="_blank" rel="noreferrer" style={{ display:'block', fontSize:13, fontWeight:600, color:'var(--accent)', margin:'8px 0 4px', textDecoration:'none' }}>
                Ouvrir / partager le ticket
              </a>
            )}
            {onMontant && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 120px' }}>
                  <label style={{ fontSize: 12.5, color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>
                    Montant (€)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={montant}
                    disabled={disabled || busyMontant}
                    onChange={e => setMontant(e.target.value)}
                    placeholder="ex. 82,50"
                    style={{
                      width: '100%', padding: '8px 10px', border: '1px solid var(--border)',
                      borderRadius: 8, fontSize: 13.5, boxSizing: 'border-box', fontFamily: 'inherit',
                    }}
                  />
                </div>
                <button
                  type="button"
                  disabled={disabled || busyMontant || !String(montant).trim()}
                  onClick={sauverMontant}
                  style={{
                    padding: '8px 12px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                    border: 'none', background: 'var(--accent)', color: '#fff',
                    opacity: disabled || busyMontant ? 0.6 : 1, marginBottom: 1,
                  }}
                >
                  {busyMontant ? '…' : 'OK'}
                </button>
              </div>
            )}
            <label className="ha-coin-replace" style={{ marginTop: 8, display: 'inline-block' }}>
              <input type="file" accept="image/*" capture="environment" disabled={disabled}
                onChange={e => { const f = e.target.files?.[0]; e.target.value=''; if (f) onCapture(f) }} />
              Reprendre
            </label>
          </div>
        )
        : (
          <label className="ha-coin-empty" style={{ maxWidth: 280 }}>
            <input type="file" accept="image/*" capture="environment" disabled={disabled}
              onChange={e => { const f = e.target.files?.[0]; e.target.value=''; if (f) onCapture(f) }} />
            <span>📷 {label || 'Ticket carburant'}</span>
          </label>
        )}
    </div>
  )
}

/**
 * Choix de paiement du plein : carte essence ASBL → pas de photo ;
 * sinon ticket ou pompe obligatoire.
 */
export function PleinCarburant({
  meta, onCapture, onMontant, onChoisirCarte, onReset, disabled,
  hintTicket, label, formation,
}) {
  const [forceTicket, setForceTicket] = useState(false)
  const mode = meta?.carte_essence ? 'carte'
    : (meta?.path || forceTicket) ? 'ticket'
      : null

  if (mode === 'carte') {
    return (
      <div>
        <p style={{
          fontSize: 14, fontWeight: 700, color: '#3B6D11', margin: '0 0 8px',
          background: '#EAF3DE', border: '1px solid #9FE1CB', borderRadius: 12, padding: '10px 12px',
        }}>
          Carte essence utilisée — pas de photo de ticket ni de pompe.
        </p>
        {!disabled && onReset && (
          <button
            type="button"
            onClick={() => { setForceTicket(false); onReset() }}
            style={{
              background: 'none', border: 'none', padding: 0, color: 'var(--accent)',
              fontSize: 13.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            Changer (ticket / pompe)
          </button>
        )}
      </div>
    )
  }

  if (mode === 'ticket') {
    return (
      <div>
        <TicketPhoto
          meta={meta?.path ? meta : null}
          onCapture={onCapture}
          onMontant={onMontant}
          disabled={disabled}
          hint={hintTicket || 'Photographiez le ticket de caisse, ou la pompe si le ticket est impossible. Indiquez le montant pour la flotte.'}
          label={label || 'Ticket / pompe'}
        />
        {!disabled && (
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
            {!meta?.path && (
              <button
                type="button"
                onClick={() => { setForceTicket(false); onReset?.() }}
                style={{
                  background: 'none', border: 'none', padding: 0, color: 'var(--text-muted)',
                  fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                ← Autre choix (carte essence)
              </button>
            )}
            {meta?.path && onChoisirCarte && (
              <button
                type="button"
                onClick={async () => {
                  setForceTicket(false)
                  await onReset?.()
                  await onChoisirCarte()
                }}
                style={{
                  background: 'none', border: 'none', padding: 0, color: 'var(--accent)',
                  fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                Remplacer par carte essence
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div>
      <p style={{ fontSize: 13.5, color: 'var(--text-muted)', margin: '0 0 10px', lineHeight: 1.45 }}>
        {formation
          ? 'Formation : choisissez carte essence (pas de photo) ou ticket / pompe.'
          : 'Photo du plein uniquement si la carte essence n’a pas été utilisée.'}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChoisirCarte?.()}
          style={{
            textAlign: 'left', padding: '12px 14px', borderRadius: 12, fontSize: 14.5, fontWeight: 700,
            border: '1.5px solid var(--border)', background: 'var(--card)', color: 'var(--heading)',
            cursor: disabled ? 'default' : 'pointer', fontFamily: 'inherit', opacity: disabled ? 0.6 : 1,
          }}
        >
          Carte essence utilisée
          <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-muted)', marginTop: 4 }}>
            Pas de photo ni de montant à rembourser
          </div>
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setForceTicket(true)}
          style={{
            textAlign: 'left', padding: '12px 14px', borderRadius: 12, fontSize: 14.5, fontWeight: 700,
            border: '1.5px solid var(--border)', background: 'var(--card)', color: 'var(--heading)',
            cursor: disabled ? 'default' : 'pointer', fontFamily: 'inherit', opacity: disabled ? 0.6 : 1,
          }}
        >
          Carte essence non utilisée
          <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-muted)', marginTop: 4 }}>
            Photo du ticket ou de la pompe + montant
          </div>
        </button>
      </div>
    </div>
  )
}

export function ticketsCarburantMission(m) {
  const photos = m?.terrain_photos || {}
  const vecteurs = Array.isArray(m?.vecteurs) && m.vecteurs.length
    ? m.vecteurs
    : Object.keys(photos).map(id => ({ id }))
  return vecteurs.map(v => {
    const p = photos[v.id] || {}
    return {
      id: v.id,
      nom: [v.nom, v.plaque].filter(Boolean).join(' · ') || 'Véhicule',
      essence: v.essence_pct,
      matin: p.ticket_carburant_matin,
      soir: p.ticket_carburant,
    }
  }).filter(x => pleinCarburantOk(x.matin) || pleinCarburantOk(x.soir))
}

/** Galerie lecture seule des 4 côtés : les marques de dégâts restent sur la photo. */
export function PhotosCotesVue({ coins, titre }) {
  const [vue, setVue] = useState(null)
  return (
    <div className="ha-rapport-photos">
      {titre && (
        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--heading)', margin: '8px 0 8px' }}>{titre}</div>
      )}
      <div className="ha-coins">
        {COTES.map(c => (
          <PhotoCoteVue key={c.id} label={c.l} meta={coins?.[c.id]} onOpen={setVue} />
        ))}
      </div>
      {vue && <PhotoViewer meta={vue} titre={titre} onClose={() => setVue(null)} />}
    </div>
  )
}

function PhotoCoteVue({ label, meta, onOpen }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { signedPhoto(meta?.path).then(setUrl) }, [meta?.path])
  const n = nbDegats(meta)
  return (
    <div className="ha-coin">
      <div className="ha-coin-label">{label}</div>
      {meta?.path
        ? (
          <button type="button" className="ha-photo-thumb" onClick={() => onOpen?.(meta)}>
            {url ? <img src={url} alt={label} /> : <div className="ha-photo-ph" />}
            <PhotoMarks marks={meta.marks} />
            {n > 0 && <span className="ha-photo-badge">{n} dégât{n > 1 ? 's' : ''}</span>}
          </button>
        )
        : (
          <div className="ha-photo-ph" style={{ minHeight: 88, display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
            Non photographié
          </div>
        )}
      {meta?.note && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{meta.note}</div>
      )}
    </div>
  )
}

export function TicketVue({ meta, titre }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { signedPhoto(meta?.path).then(setUrl) }, [meta?.path])
  if (!meta?.path) return null
  return (
    <div style={{ marginBottom: 12 }}>
      {titre && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 6 }}>{titre}</div>}
      {url
        ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={titre || 'Ticket'} style={{ maxWidth: '100%', maxHeight: 280, borderRadius: 10, border: '1px solid var(--border)', display: 'block' }} /></a>
        : <div className="ha-photo-ph" style={{ height: 120, borderRadius: 10 }} />}
      {url && (
        <a href={url} target="_blank" rel="noreferrer" style={{ display: 'inline-block', marginTop: 6, fontSize: 13.5, fontWeight: 600, color: 'var(--accent)', textDecoration: 'none' }}>
          Ouvrir / envoyer le ticket
        </a>
      )}
    </div>
  )
}
