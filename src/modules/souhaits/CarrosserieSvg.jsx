/**
 * Check carrosserie — SVG Transit (zones .zone) + croix au point cliqué.
 * Les croix sont dessinées DANS le SVG (coords viewBox) pour éviter tout décalage
 * selon la largeur de colonne (souhaits vs flotte).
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
  s = s.replace(
    '</style>',
    `.zone.has-mark{fill:#fee2e2!important}`
    + `.zone.has-mark.ancien{fill:#fce7eb!important}`
    + '.ha-carros-croix-layer{pointer-events:none}'
    + '.ha-carros-croix-layer text{font-family:system-ui,sans-serif;font-weight:900;'
    + 'paint-order:stroke;stroke:#fff;stroke-width:0.12em;stroke-linejoin:round}'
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

function syncCroixSvg(svg, marks, vueId) {
  if (!svg) return
  const NS = 'http://www.w3.org/2000/svg'
  let layer = svg.querySelector('g.ha-carros-croix-layer')
  if (!layer) {
    layer = document.createElementNS(NS, 'g')
    layer.setAttribute('class', 'ha-carros-croix-layer')
    svg.appendChild(layer)
  }
  while (layer.firstChild) layer.removeChild(layer.firstChild)

  const vb = svg.viewBox?.baseVal
  if (!vb?.width || !vb?.height) return
  const taille = Math.min(vb.width, vb.height) * 0.055
  const liste = (marks || []).filter(m => m.vue === vueId && m.x != null && m.y != null)

  for (const m of liste) {
    const cx = vb.x + Number(m.x) * vb.width
    const cy = vb.y + Number(m.y) * vb.height
    const t = document.createElementNS(NS, 'text')
    t.setAttribute('x', String(cx))
    t.setAttribute('y', String(cy))
    t.setAttribute('text-anchor', 'middle')
    t.setAttribute('dominant-baseline', 'middle')
    t.setAttribute('font-size', String(taille))
    t.setAttribute('fill', m.ancien ? '#8B1A2B' : '#C8435A')
    t.textContent = '×'
    layer.appendChild(t)
  }
}

function SvgVue({ vueId, label, raw, marks, onAddMark, disabled }) {
  const host = useRef(null)
  const html = namespaceSvg(raw, `ha-${vueId}`)

  useEffect(() => {
    const root = host.current
    if (!root) return
    const svg = root.querySelector('svg')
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
      el.classList.toggle(
        'ancien',
        !!(on && zonesAnciennes.has(z)
          && !(marks || []).some(m => m.vue === vueId && m.zoneId === z && !m.ancien)),
      )
    })
    syncCroixSvg(svg, marks, vueId)
  }, [marks, vueId, html])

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
      <div className="ha-carros-wrap">
        <div
          ref={host}
          className="ha-carros-svg-host"
          style={{ pointerEvents: disabled ? 'none' : 'auto' }}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </div>
  )
}

export function FordTransitL2H2({ marks = [], onAddMark, onToggleZone, disabled }) {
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
          display: flex;
          justify-content: center;
          align-items: center;
        }
        /* Ratio préservé : évite le letterbox qui décalait les croix HTML */
        .ha-carros-svg-host svg {
          width: auto;
          height: auto;
          max-width: 100%;
          max-height: 340px;
          display: block;
        }
      `}</style>
    </div>
  )
}

export function CarrosserieParSchema({ schemaId, ...props }) {
  if (schemaId === 'ford_transit_l2h2') return <FordTransitL2H2 {...props} />
  return null
}
