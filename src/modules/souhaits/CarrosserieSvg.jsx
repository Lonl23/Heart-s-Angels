/**
 * Check carrosserie — SVG Transit (zones .zone) + croix au point cliqué.
 */
import { useEffect, useRef } from 'react'
import svgGauche from '@/assets/carrosserie/cote-gauche.svg?raw'
import svgDroit from '@/assets/carrosserie/cote-droit.svg?raw'
import svgAvant from '@/assets/carrosserie/avant.svg?raw'
import svgArriere from '@/assets/carrosserie/arriere.svg?raw'

const VUES = [
  { id: 'gauche', label: 'Côté gauche (conducteur)', raw: svgGauche },
  { id: 'droit', label: 'Côté droit (passager)', raw: svgDroit },
  { id: 'avant', label: 'Avant', raw: svgAvant },
  { id: 'arriere', label: 'Arrière', raw: svgArriere },
]

function namespaceSvg(raw, prefix) {
  let s = String(raw)
  const ids = [...s.matchAll(/\bid="([^"]+)"/g)].map(m => m[1])
  ids.sort((a, b) => b.length - a.length)
  for (const id of ids) {
    const ns = `${prefix}__${id}`
    s = s.split(`id="${id}"`).join(`id="${ns}"`)
    s = s.split(`url(#${id})`).join(`url(#${ns})`)
  }
  // Zone touchée (a au moins une croix) : léger fond, sans remplacer la croix
  s = s.replace(
    '</style>',
    `.zone.has-mark{fill:#fee2e2!important}`
    + `.zone.has-mark.ancien{fill:#fce7eb!important}`
    + '</style>',
  )
  return s
}

function pointDansSvg(svg, clientX, clientY) {
  if (!svg?.createSVGPoint || !svg.getScreenCTM) return null
  const pt = svg.createSVGPoint()
  pt.x = clientX
  pt.y = clientY
  const ctm = svg.getScreenCTM()
  if (!ctm) return null
  const local = pt.matrixTransform(ctm.inverse())
  const vb = svg.viewBox?.baseVal
  if (!vb || !vb.width || !vb.height) {
    const b = svg.getBBox?.()
    if (!b?.width) return null
    return {
      x: Math.min(1, Math.max(0, (local.x - b.x) / b.width)),
      y: Math.min(1, Math.max(0, (local.y - b.y) / b.height)),
    }
  }
  return {
    x: Math.min(1, Math.max(0, (local.x - vb.x) / vb.width)),
    y: Math.min(1, Math.max(0, (local.y - vb.y) / vb.height)),
  }
}

function Croix({ x, y, ancien }) {
  return (
    <span
      aria-hidden
      className="ha-carros-croix"
      style={{
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        color: ancien ? '#8B1A2B' : '#C8435A',
      }}
    >
      ×
    </span>
  )
}

function SvgVue({ vueId, label, raw, marks, onAddMark, disabled }) {
  const host = useRef(null)
  const wrap = useRef(null)
  const html = namespaceSvg(raw, `ha-${vueId}`)
  const marksVue = (marks || []).filter(m => m.vue === vueId && m.x != null && m.y != null)

  useEffect(() => {
    const root = host.current
    if (!root) return
    const zonesAvec = new Set()
    const zonesAnciennes = new Set()
    for (const m of marks || []) {
      if (m.vue !== vueId || !m.zoneId) continue
      zonesAvec.add(m.zoneId)
      if (m.ancien) zonesAnciennes.add(m.zoneId)
    }
    root.querySelectorAll('.zone').forEach(el => {
      const z = el.getAttribute('data-zone')
      const on = z && zonesAvec.has(z)
      el.classList.toggle('has-mark', !!on)
      el.classList.toggle('ancien', !!(on && zonesAnciennes.has(z) && ![...marks || []].some(m => m.vue === vueId && m.zoneId === z && !m.ancien)))
    })
  }, [marks, vueId])

  useEffect(() => {
    const root = host.current
    if (!root || disabled) return undefined
    function onClick(e) {
      const el = e.target.closest?.('.zone')
      if (!el || !root.contains(el)) return
      e.preventDefault()
      const zoneId = el.getAttribute('data-zone')
      if (!zoneId) return
      const svg = el.ownerSVGElement || root.querySelector('svg')
      const pt = pointDansSvg(svg, e.clientX, e.clientY)
      if (!pt) return
      const zoneLabel = el.getAttribute('data-label') || el.querySelector('title')?.textContent || zoneId
      onAddMark?.({
        vue: vueId,
        zoneId,
        zoneLabel,
        x: Math.round(pt.x * 1000) / 1000,
        y: Math.round(pt.y * 1000) / 1000,
      })
    }
    root.addEventListener('click', onClick)
    return () => root.removeEventListener('click', onClick)
  }, [disabled, onAddMark, vueId])

  return (
    <div className="ha-carros-vue">
      <div className="ha-carros-vue-l">{label}</div>
      <div ref={wrap} className="ha-carros-wrap">
        <div
          ref={host}
          className="ha-carros-svg-host"
          style={{ pointerEvents: disabled ? 'none' : 'auto' }}
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {marksVue.map(m => (
          <Croix key={m.id} x={m.x} y={m.y} ancien={!!m.ancien} />
        ))}
      </div>
    </div>
  )
}

export function FordTransitL2H2({ marks = [], onAddMark, onToggleZone, disabled }) {
  // Compat : anciens appels onToggleZone
  const add = onAddMark || onToggleZone
  return (
    <div className="ha-carros-grid">
      {VUES.map(v => (
        <SvgVue
          key={v.id}
          vueId={v.id}
          label={v.label}
          raw={v.raw}
          marks={marks}
          onAddMark={add}
          disabled={disabled}
        />
      ))}
      <style>{`
        .ha-carros-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }
        @media (max-width: 640px) {
          .ha-carros-grid { grid-template-columns: 1fr; }
        }
        .ha-carros-vue {
          background: #fff;
          border: 1px solid var(--border, #E3EBEC);
          border-radius: 10px;
          padding: 8px 8px 6px;
        }
        .ha-carros-vue-l {
          font-size: 12.5px;
          font-weight: 700;
          color: var(--heading, #0E4A5A);
          margin-bottom: 4px;
        }
        .ha-carros-wrap {
          position: relative;
          width: 100%;
          border-radius: 6px;
          overflow: hidden;
          background: #fff;
        }
        .ha-carros-svg-host {
          width: 100%;
          line-height: 0;
          touch-action: manipulation;
        }
        .ha-carros-svg-host svg {
          width: 100%;
          height: auto;
          display: block;
          max-height: 340px;
        }
        .ha-carros-croix {
          position: absolute;
          width: 26px;
          height: 26px;
          margin-left: -13px;
          margin-top: -13px;
          pointer-events: none;
          font-size: 26px;
          font-weight: 900;
          line-height: 26px;
          text-align: center;
          text-shadow: 0 0 3px #fff, 0 0 3px #fff;
          user-select: none;
        }
      `}</style>
    </div>
  )
}

export function CarrosserieParSchema({ schemaId, ...props }) {
  if (schemaId === 'ford_transit_l2h2') return <FordTransitL2H2 {...props} />
  return null
}
