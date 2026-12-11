import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import config from '@/app.config'
import { mesurerEtapes, fmtMesure, totalMesures } from '@/lib/itineraire'
// Briques d'interface partagées (thème + mobile)
export const inp = { width:'100%', padding:'9px 12px', border:'1px solid var(--border)', borderRadius:9, fontSize:13.5, background:'var(--surface)', color:'var(--text)', boxSizing:'border-box', fontFamily:'inherit' }
export const lbl = { fontSize:12.5, color:'var(--text-muted)', display:'block', marginBottom:5 }

export function Page({ title, subtitle, action, children, fill }) {
  const head = title || subtitle || action
  return (
    <div className={fill ? 'ha-page-fill' : undefined} style={{ padding:'clamp(16px,3vw,28px)', width:'100%', boxSizing:'border-box' }}>
      {head && (
        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, flexWrap:'wrap', marginBottom: subtitle ? 12 : 20 }}>
          <div>
            {title ? <h1 style={{ fontSize:'1.7rem', color:'var(--heading)', margin:0 }}>{title}</h1> : null}
            {subtitle && <p style={{ margin:'4px 0 0', color:'var(--text-muted)', fontSize:13.5 }}>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </div>
  )
}
export function Card({ children, style, clickable, onClick, className, ...rest }) {
  return (
    <div className={['ha-carte', clickable ? 'ha-click' : '', className].filter(Boolean).join(' ')}
      onClick={onClick} {...rest}
      style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:16, padding:'16px 18px', ...style }}>
      {children}
    </div>
  )
}
export function Btn({ children, onClick, kind='primary', type='button', disabled, style, title }) {
  const kinds = {
    primary: { background:'var(--accent)', color:'#fff', border:'none' },
    soft:    { background:'var(--bg-alt)', color:'var(--text-2)', border:'1px solid var(--border)' },
    danger:  { background:'#FCEBEB', color:'#C8435A', border:'none' },
    ok:      { background:'#EAF3DE', color:'#3B6D11', border:'none' },
  }
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title}
      style={{ padding:'8px 14px', borderRadius:9, fontSize:13.5, fontWeight:600, fontFamily:'inherit', ...kinds[kind], ...style }}>
      {children}
    </button>
  )
}
export function F({ label, value, set, type='text', placeholder, required, disabled, readOnly }) {
  const lock = disabled || readOnly
  return <div style={{ marginBottom:10 }}><label style={lbl}>{label}{required&&' *'}</label><input type={type} value={value??''} onChange={e=>{ if (!lock && set) set(e.target.value) }} placeholder={placeholder} required={required} disabled={disabled} readOnly={!!readOnly} style={{ ...inp, opacity: disabled ? .65 : 1 }} /></div>
}
export function TA({ label, value, set, rows=3, placeholder, readOnly, disabled }) {
  const lock = !!(disabled || readOnly)
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={lbl}>{label}</label>
      <textarea
        value={value ?? ''}
        onChange={e => { if (!lock && set) set(e.target.value) }}
        rows={rows}
        placeholder={placeholder}
        readOnly={lock}
        disabled={!!disabled}
        style={{ ...inp, resize: 'vertical', opacity: disabled ? 0.65 : 1 }}
      />
    </div>
  )
}
export function Sel({ label, value, set, options, disabled }) {
  return <div style={{ marginBottom:10 }}><label style={lbl}>{label}</label><select value={value??''} onChange={e=>set(e.target.value)} disabled={disabled} style={{ ...inp, opacity: disabled ? .65 : 1 }}>{options.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select></div>
}

export function Tabs({ items, value, onChange, extra }) {
  return (
    <div className="ha-tabs">
      {items.map(it => (
        <button key={it.v} type="button" className={'ha-tab' + (value===it.v ? ' is-on' : '')} onClick={()=>onChange(it.v)}>
          {it.l}{it.badge > 0 && <span className="ha-tab-badge">{it.badge}</span>}
        </button>
      ))}
      {extra && <span style={{ marginLeft:'auto', alignSelf:'center', paddingBottom:8 }}>{extra}</span>}
    </div>
  )
}

export function Empty({ title, hint, action }) {
  return (
    <div className="ha-empty">
      <div style={{ fontWeight:600, color:'var(--text-2)' }}>{title}</div>
      {hint && <p>{hint}</p>}
      {action && <div style={{ marginTop:14 }}>{action}</div>}
    </div>
  )
}

export function Flash({ kind='ok', children }) {
  return <div className={'ha-flash ha-flash-' + kind}>{children}</div>
}

export function StatutFlow({ value, info, pipeline, extras=[], onPick, locked=false }) {
  return (
    <div className="ha-step">
      {pipeline.map((k, i) => {
        const st = info(k)
        const on = value === k
        return (
          <span key={k} style={{ display:'contents' }}>
            {i > 0 && <span className="ha-step-sep">›</span>}
            <button type="button" className={'ha-step-btn' + (on ? ' is-on' : '')}
              disabled={locked && !on}
              style={on ? { background: st.c, color:'#fff' } : { color: st.c, borderColor: st.c + '55' }}
              onClick={()=>{ if (locked) return; onPick(k) }} title={locked && !on ? 'Statut verrouillé' : st.l}>
              {st.l}
            </button>
          </span>
        )
      })}
      {extras.map(k => {
        const st = info(k)
        const on = value === k
        return (
          <button key={k} type="button" className={'ha-step-btn' + (on ? ' is-on' : '')}
            disabled={locked && !on}
            style={on ? { background: st.c, color:'#fff' } : { color: st.c, borderColor: st.c + '66' }}
            onClick={()=>{ if (locked) return; onPick(k) }}>
            {st.l}
          </button>
        )
      })}
    </div>
  )
}

export function Loading({ text='Chargement…' }) {
  return <p style={{ color:'var(--text-muted)', padding:'8px 0' }}>{text}</p>
}

// Formats belges autorisés : +32 xxx.xx.xx.xx (9 chiffres, GSM) ou +32 xx.xx.xx.xx (8 chiffres, fixe).
export const PHONE_AIDE = 'Formats : +32 xxx.xx.xx.xx (GSM) ou +32 xx.xx.xx.xx (fixe)'

export function digitsPhoneBE(raw) {
  let s = String(raw || '').replace(/\D/g, '')
  if (s.startsWith('00')) s = s.slice(2)
  if (s.startsWith('32')) s = s.slice(2)
  if (s.startsWith('0')) s = s.slice(1)
  return s
}

export function formatPhone(raw) {
  if (!raw || !String(raw).trim()) return ''
  const d = digitsPhoneBE(raw)
  if (!d) return ''
  const grouper = (head, rest) => {
    const parts = head ? [head] : []
    for (let i = 0; i < rest.length; i += 2) parts.push(rest.slice(i, i + 2))
    return `+32 ${parts.filter(Boolean).join('.')}`
  }
  if (d.length >= 9) return grouper(d.slice(0, 3), d.slice(3, 9))
  if (d.length === 8) return grouper(d.slice(0, 2), d.slice(2, 8))
  if (d[0] === '4' && d.length > 2) return grouper(d.slice(0, 3), d.slice(3))
  return grouper('', d)
}

export function phoneValide(raw) {
  if (!raw || !String(raw).trim()) return true
  const d = digitsPhoneBE(raw)
  return d.length === 8 || d.length === 9
}

export function PhoneF({ label, value, set, required, placeholder = '+32 xxx.xx.xx.xx' }) {
  const [v, setV] = useState(value ?? '')
  const [err, setErr] = useState(false)
  useEffect(() => { setV(value ?? '') }, [value])
  function commit() {
    const f = formatPhone(v)
    setV(f)
    set(f)
    setErr(!!f && !phoneValide(f))
  }
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={lbl}>{label}{required && ' *'}</label>
      <input type="tel" value={v} placeholder={placeholder}
        onChange={e => { setV(e.target.value); setErr(false) }}
        onBlur={commit}
        style={{ ...inp, borderColor: err ? '#C8435A' : undefined }} />
      <div style={{ fontSize: 11.5, color: err ? '#C8435A' : 'var(--text-faint)', marginTop: 3 }}>{PHONE_AIDE}</div>
    </div>
  )
}

/**
 * Modale applicative.
 * Par défaut : pas de fermeture au clic sur le fond (évite de perdre une saisie).
 * Avec footer (Enregistrer / Annuler) : la croix est masquée — il faut enregistrer ou annuler.
 * Sans footer : la croix reste (ex. listes de choix).
 * closeOnScrim / showClose forcent le comportement si besoin.
 */
export function Modal({ title, onClose, children, footer, wide, xl, closeOnScrim = false, showClose }) {
  const croix = showClose != null ? !!showClose : !footer
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
  useEffect(() => {
    function onKey(e) {
      if (e.key !== 'Escape') return
      // Escape = annuler uniquement si croix visible (pas de formulaire à valider).
      if (croix) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [croix, onClose])
  const noeud = (
    <div
      className="ha-modal-scrim"
      onClick={closeOnScrim ? onClose : undefined}
      role="presentation"
    >
      <div className={'ha-modal' + (xl ? ' is-xl' : wide ? ' is-wide' : '')} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="ha-modal-head">
          <div className="ha-modal-title">{title}</div>
          {croix && (
            <button type="button" className="ha-modal-x" onClick={onClose} aria-label="Fermer">✕</button>
          )}
        </div>
        <div className="ha-modal-body">{children}</div>
        {footer && <div className="ha-modal-foot">{footer}</div>}
      </div>
    </div>
  )
  if (typeof document === 'undefined') return noeud
  return createPortal(noeud, document.body)
}

export function fmtAdresse(a) {
  if (!a || typeof a !== 'object') return typeof a === 'string' ? a : ''
  const l1 = [a.rue, a.numero].filter(Boolean).join(' ')
  const l2 = [a.cp, a.localite].filter(Boolean).join(' ')
  return [l1, l2, a.pays].filter(Boolean).join(', ')
}

export function texteGps(a) {
  if (!a) return ''
  if (typeof a === 'string') return a.trim()
  return fmtAdresse(a)
}

export function urlGoogleMaps(a) {
  const q = texteGps(a)
  if (!q) return ''
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`
}

export const URL_WAZE_TRAFIC = 'https://www.waze.com/fr/live-map'

export function urlWaze(a) {
  const q = texteGps(a)
  if (!q) return ''
  return `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`
}

/** Planification trajet (Live Map PC) vs navigation app. */
export function hrefWaze(a, mode = 'naviguer') {
  if (mode === 'planifier') return URL_WAZE_TRAFIC
  return urlWaze(a)
}

export function urlItineraireMaps(etapes) {
  const pts = (etapes || []).map(texteGps).filter(Boolean)
  if (pts.length < 2) return ''
  const origin = encodeURIComponent(pts[0])
  const destination = encodeURIComponent(pts[pts.length - 1])
  const mid = pts.slice(1, -1).map(encodeURIComponent).join('|')
  const waypoints = mid ? `&waypoints=${mid}` : ''
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=driving${waypoints}`
}

/**
 * Temps / km estimés entre étapes (OSRM).
 * @param {boolean} [boutons=true] — si false, n’affiche que les durées (ex. terrain déjà navigable via NavMission).
 */
export function LiensTrajet({ etapes, wazeMode = 'naviguer', boutons = true }) {
  const pts = (etapes || []).map(e => ({ label: e.label, q: texteGps(e.adresse || e.texte) })).filter(e => e.q)
  const cle = pts.map(p => p.q).join('\n')
  const [legs, setLegs] = useState(null)
  const [attente, setAttente] = useState(false)
  useEffect(() => {
    const textes = cle.split('\n').filter(Boolean)
    if (textes.length < 2) return undefined
    let stop = false
    setLegs(null)
    setAttente(false)
    const t = setTimeout(() => {
      if (!stop) setAttente(true)
      mesurerEtapes(textes).then(rows => {
        if (!stop) { setLegs(Array.isArray(rows) ? rows : []); setAttente(false) }
      }).catch(() => { if (!stop) { setLegs([]); setAttente(false) } })
    }, 400)
    return () => { stop = true; clearTimeout(t) }
  }, [cle])
  if (pts.length < 2) return null
  const maps = urlItineraireMaps(pts.map(p => p.q))
  const total = Array.isArray(legs) ? totalMesures(legs) : null
  const echec = Array.isArray(legs) && legs.length > 0 && !legs.some(l => l && Number.isFinite(l.metres))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '8px 0 12px' }}>
      {pts.slice(0, -1).map((p, i) => {
        const dest = pts[i + 1]
        const leg = boutons ? urlItineraireMaps([p.q, dest.q]) : ''
        const mesure = Array.isArray(legs) ? fmtMesure(legs[i]) : ''
        return (
          <div key={`${p.label}-${dest.label}-${i}`} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--text)' }}>{p.label} → {dest.label}</span>
            {mesure && (
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--heading)' }}>
                {mesure}{pts.length === 2 ? ' · Conditions normales' : ''}
              </span>
            )}
            {attente && !mesure && <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>calcul…</span>}
            {!attente && !mesure && echec && (
              <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>estimation indisponible</span>
            )}
            {boutons && leg && <a className="ha-gps-btn" href={leg} target="_blank" rel="noopener noreferrer">Google Maps</a>}
            {boutons && (
              <a className="ha-gps-btn is-waze" href={hrefWaze(dest.q, wazeMode)} target="_blank" rel="noopener noreferrer" title={wazeMode === 'planifier' ? 'Planifier sur Waze Live Map' : 'Ouvrir dans Waze'}>Waze</a>
            )}
          </div>
        )
      })}
      {total && pts.length > 2 && (
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--heading)' }}>Total {fmtMesure(total)} · Conditions normales</div>
      )}
      {boutons && pts.length > 2 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {maps && <a className="ha-gps-btn" href={maps} target="_blank" rel="noopener noreferrer">Itinéraire complet</a>}
          {wazeMode === 'planifier' ? null : (
            <a className="ha-gps-btn is-waze" href={URL_WAZE_TRAFIC} target="_blank" rel="noopener noreferrer">Trafic Waze</a>
          )}
        </div>
      )}
    </div>
  )
}

export function LiensGps({ adresse, texte, onClick, wazeMode = 'naviguer' }) {
  const q = texte || texteGps(adresse)
  if (!q) return null
  const stop = e => { e.stopPropagation(); onClick?.(e) }
  const wazeHref = hrefWaze(q, wazeMode)
  return (
    <span className="ha-gps" onClick={stop}>
      <a className="ha-gps-btn" href={urlGoogleMaps(q)} target="_blank" rel="noopener noreferrer" onClick={stop}>Google Maps</a>
      <a
        className="ha-gps-btn is-waze"
        href={wazeHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={stop}
        title={wazeMode === 'planifier' ? 'Planifier le trajet sur Waze Live Map' : 'Ouvrir dans Waze'}
      >Waze</a>
    </span>
  )
}

export function AdresseAffichee({ value, texte, label, compact, wazeMode = 'naviguer', liens = true }) {
  const t = texte || texteGps(value)
  if (!t) return null
  return (
    <div className={'ha-addr' + (compact ? ' is-compact' : '')}>
      {label && <div className="ha-addr-lab">{label}</div>}
      <div className="ha-addr-txt">{t}</div>
      {liens !== false && <LiensGps adresse={value} texte={t} wazeMode={wazeMode} />}
    </div>
  )
}

export function AddressFields({ value, set, wazeMode = 'naviguer', recherche = true }) {
  const a = value && typeof value === 'object' ? value : {}
  const up = (k, v) => set({ ...a, [k]: v })
  const txt = fmtAdresse(a)
  const [suggestions, setSuggestions] = useState([])
  const [cpBusy, setCpBusy] = useState(false)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState([])
  const [rechBusy, setRechBusy] = useState(false)
  const [rechErr, setRechErr] = useState(null)
  const cp = String(a.cp || '').replace(/\D/g, '').slice(0, 4)
  const localiteVide = !String(a.localite || '').trim()

  useEffect(() => {
    let stop = false
    if (cp.length !== 4) {
      setSuggestions([])
      setCpBusy(false)
      return undefined
    }
    setCpBusy(true)
    const t = setTimeout(() => {
      import('@/lib/codesPostauxBe').then(({ localitesDepuisCp }) => localitesDepuisCp(cp)).then(places => {
        if (stop) return
        setSuggestions(places)
        setCpBusy(false)
      }).catch(() => { if (!stop) { setSuggestions([]); setCpBusy(false) } })
    }, 280)
    return () => { stop = true; clearTimeout(t) }
  }, [cp])

  useEffect(() => {
    if (!suggestions.length || cp.length !== 4) return
    if (!localiteVide) {
      if (!a.pays) set({ ...a, pays: 'Belgique' })
      return
    }
    import('@/lib/codesPostauxBe').then(({ localiteParDefaut }) => {
      const p = localiteParDefaut(suggestions) || (suggestions.length === 1 ? suggestions[0] : null)
      if (!p) {
        if (!a.pays) set({ ...a, pays: 'Belgique' })
        return
      }
      set({ ...a, cp: p.cp, localite: p.localite, pays: a.pays || p.pays || 'Belgique' })
    }).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fill once when CP resolves
  }, [suggestions, cp, localiteVide])

  useEffect(() => {
    if (!recherche) return undefined
    const needle = q.trim()
    if (needle.length < 3) {
      setHits([])
      setRechBusy(false)
      setRechErr(null)
      return undefined
    }
    let stop = false
    setRechBusy(true)
    setRechErr(null)
    const t = setTimeout(() => {
      import('@/lib/rechercheAdresse').then(({ rechercherAdresses }) => rechercherAdresses(needle)).then(rows => {
        if (stop) return
        setHits(rows)
        setRechBusy(false)
      }).catch(e => {
        if (stop) return
        setHits([])
        setRechBusy(false)
        setRechErr(e?.message || 'Recherche impossible')
      })
    }, 350)
    return () => { stop = true; clearTimeout(t) }
  }, [q, recherche])

  function appliquerHit(hit) {
    const adr = hit?.adresse || {}
    set({
      ...a,
      rue: adr.rue || '',
      numero: adr.numero || '',
      cp: adr.cp || '',
      localite: adr.localite || '',
      pays: adr.pays || a.pays || 'Belgique',
    })
    setQ('')
    setHits([])
    setRechErr(null)
  }

  return (
    <div>
      {recherche && (
        <div style={{ marginBottom: 10 }}>
          <F
            label="Rechercher une adresse"
            value={q}
            set={setQ}
            placeholder="Ex. Rue de la Loi 16 Bruxelles"
          />
          {rechBusy && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: -4 }}>Recherche…</div>}
          {rechErr && <div style={{ fontSize: 12.5, color: 'var(--danger, #B42318)', marginTop: -4 }}>{rechErr}</div>}
          {!rechBusy && hits.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
              {hits.map((h, i) => (
                <button
                  key={`${h.libelle}-${i}`}
                  type="button"
                  onClick={() => appliquerHit(h)}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    border: '1px solid var(--border)',
                    background: 'var(--card)',
                    fontFamily: 'inherit',
                  }}
                >
                  <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: 14 }}>{h.libelle}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    Remplit rue, n°, code postal, localité et pays
                  </div>
                </button>
              ))}
            </div>
          )}
          {!rechBusy && q.trim().length >= 3 && !hits.length && !rechErr && (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>Aucun résultat</div>
          )}
        </div>
      )}
      <div style={{ display:'grid', gridTemplateColumns:'minmax(0,2fr) minmax(0,1fr)', gap:'0 10px' }}>
        <F label="Rue" value={a.rue||''} set={v=>up('rue',v)} />
        <F label="Numéro" value={a.numero||''} set={v=>up('numero',v)} />
        <F label="Code postal" value={a.cp||''} set={v=>up('cp', String(v || '').replace(/\D/g, '').slice(0, 4))} />
        <F label="Localité / sous-localité" value={a.localite||''} set={v=>up('localite',v)} />
        <div style={{ gridColumn:'1 / -1' }}><F label="Pays" value={a.pays||''} set={v=>up('pays',v)} /></div>
      </div>
      {cpBusy && <div style={{ fontSize:12.5, color:'var(--text-muted)', margin:'-4px 0 8px' }}>Recherche de localité…</div>}
      {!cpBusy && suggestions.length > 1 && (
        <div style={{ display:'flex', flexWrap:'wrap', gap:6, margin:'-4px 0 10px' }}>
          {suggestions.map(p => (
            <button
              key={p.localite}
              type="button"
              className={'ha-tab-like' + (a.localite === p.localite ? ' is-on' : '')}
              onClick={() => set({ ...a, cp: p.cp, localite: p.localite, pays: p.pays || 'Belgique' })}
            >{p.localite}</button>
          ))}
        </div>
      )}
      {txt && (
        <div style={{ margin: '-4px 0 10px' }}>
          <LiensGps adresse={a} wazeMode={wazeMode} />
        </div>
      )}
    </div>
  )
}

export function Pill({ children, color='var(--accent)', bg='var(--bg-alt)' }) {
  return <span style={{ background:bg, color, padding:'2px 9px', borderRadius:99, fontSize:11.5, fontWeight:600, whiteSpace:'nowrap' }}>{children}</span>
}

export function PillFictif() {
  return <Pill color="#6B4C9A" bg="#F3EAFB">Fictif</Pill>
}

export function Logo({ size = 72, style, className }) {
  const src = config.organisation?.logoUrl || '/icons/ha-logo-512-v4.png'
  return (
    <img src={src} alt={config.organisation?.nom || "Heart's Angels"} width={size} height={size}
      className={className}
      style={{ display:'block', objectFit:'contain', flexShrink:0, ...style }} />
  )
}
