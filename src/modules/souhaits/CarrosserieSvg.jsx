/**
 * Check carrosserie — planche exacte Ford Transit L2H2 (fichier fourni).
 * Import Vite → URL correctement résolue en PWA / sous-dossier / zip.
 */
import { useRef } from 'react'
import plancheTransit from '@/assets/carrosserie/ford-transit-l2h2.png'

export const PLANCHE_FORD_TRANSIT_L2H2 = plancheTransit

function CroixPct({ x, y, ancien }) {
  const left = `${x * 100}%`
  const top = `${y * 100}%`
  const color = ancien ? '#8B1A2B' : '#C8435A'
  return (
    <span
      aria-hidden
      style={{
        position: 'absolute',
        left,
        top,
        width: 22,
        height: 22,
        marginLeft: -11,
        marginTop: -11,
        pointerEvents: 'none',
        color,
        fontSize: 22,
        fontWeight: 900,
        lineHeight: '22px',
        textAlign: 'center',
        textShadow: '0 0 2px #fff, 0 0 2px #fff',
        userSelect: 'none',
      }}
    >
      ×
    </span>
  )
}

/**
 * Affiche la planche fournie ; tap = croix en coords relatives 0–1 (vue: planche).
 */
export function FordTransitL2H2({ marks = [], onAddMark, disabled }) {
  const box = useRef(null)

  function handlePointer(e) {
    if (disabled || !onAddMark || !box.current) return
    const r = box.current.getBoundingClientRect()
    if (!r.width || !r.height) return
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    onAddMark({ vue: 'planche', x, y })
  }

  const marksPlanche = (marks || []).filter(m =>
    m.vue === 'planche' || (m.vue == null && m.x <= 1 && m.y <= 1)
  )

  return (
    <div className="ha-carros-planche">
      <div
        ref={box}
        className="ha-carros-hit"
        onClick={handlePointer}
        role="img"
        aria-label="Ford Transit L2H2 — 4 vues carrosserie"
        style={{ cursor: disabled ? 'default' : 'crosshair', touchAction: 'manipulation' }}
      >
        <img
          src={plancheTransit}
          alt="Ford Transit L2H2 — côtés, avant, arrière"
          draggable={false}
          style={{ width: '100%', height: 'auto', display: 'block', userSelect: 'none', pointerEvents: 'none' }}
        />
        {marksPlanche.map((mk, i) => (
          <CroixPct key={mk.id || i} x={mk.x} y={mk.y} ancien={!!mk.ancien} />
        ))}
      </div>
      <style>{`
        .ha-carros-planche {
          background: #fff;
          border: 1px solid var(--border, #E3EBEC);
          border-radius: 10px;
          padding: 6px;
          overflow: hidden;
        }
        .ha-carros-hit {
          position: relative;
          width: 100%;
          border-radius: 6px;
          overflow: hidden;
          background: #fff;
        }
      `}</style>
    </div>
  )
}

export function CarrosserieParSchema({ schemaId, ...props }) {
  if (schemaId === 'ford_transit_l2h2') return <FordTransitL2H2 {...props} />
  return null
}
