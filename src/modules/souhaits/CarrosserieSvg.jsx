/**
 * Check carrosserie — SVG Ford Transit Custom fournis (zones .zone / data-zone déjà dedans).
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

/** Préfixe les id / url(#…) pour éviter les collisions entre les 4 SVG sur la même page. */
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
    `.zone.selected{fill:#fecaca!important;stroke:#C8435A!important;stroke-width:2.2}`
    + `.zone.selected.ancien{fill:#f3d0d6!important;stroke:#8B1A2B!important}`
    + '</style>',
  )
  return s
}

function SvgVue({ vueId, label, raw, marks, onToggleZone, disabled }) {
  const host = useRef(null)
  const html = namespaceSvg(raw, `ha-${vueId}`)

  useEffect(() => {
    const root = host.current
    if (!root) return
    const selected = new Map()
    for (const m of marks || []) {
      if (m.vue !== vueId || !m.zoneId) continue
      const key = String(m.zoneId).includes(':')
        ? String(m.zoneId).split(':').pop()
        : String(m.zoneId)
      selected.set(key, m)
    }
    root.querySelectorAll('.zone').forEach(el => {
      const z = el.getAttribute('data-zone')
      const mk = z ? selected.get(z) : null
      el.classList.toggle('selected', !!mk)
      el.classList.toggle('ancien', !!(mk && mk.ancien))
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
      const zoneLabel = el.getAttribute('data-label') || el.querySelector('title')?.textContent || zoneId
      onToggleZone?.({
        vue: vueId,
        zoneId,
        zoneLabel,
        zone: { id: zoneId, label: zoneLabel },
      })
    }
    root.addEventListener('click', onClick)
    return () => root.removeEventListener('click', onClick)
  }, [disabled, onToggleZone, vueId])

  return (
    <div className="ha-carros-vue">
      <div className="ha-carros-vue-l">{label}</div>
      <div
        ref={host}
        className="ha-carros-svg-host"
        style={{ pointerEvents: disabled ? 'none' : 'auto' }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  )
}

export function FordTransitL2H2({ marks = [], onToggleZone, disabled }) {
  return (
    <div className="ha-carros-grid">
      {VUES.map(v => (
        <SvgVue
          key={v.id}
          vueId={v.id}
          label={v.label}
          raw={v.raw}
          marks={marks}
          onToggleZone={onToggleZone}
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
        .ha-carros-svg-host {
          width: 100%;
          line-height: 0;
          border-radius: 6px;
          overflow: hidden;
          background: #fff;
          touch-action: manipulation;
        }
        .ha-carros-svg-host svg {
          width: 100%;
          height: auto;
          display: block;
          max-height: 340px;
        }
      `}</style>
    </div>
  )
}

export function CarrosserieParSchema({ schemaId, ...props }) {
  if (schemaId === 'ford_transit_l2h2') return <FordTransitL2H2 {...props} />
  return null
}
