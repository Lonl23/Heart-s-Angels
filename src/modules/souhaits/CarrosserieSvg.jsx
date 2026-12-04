/**
 * Check carrosserie — le dessin fourni (Ford Transit L2H2) est affiché tel quel.
 * Un tap pose une croix aux coordonnées relatives (0–1) de la planche.
 */

/** Planche exacte envoyée pour la plaque 2 BNZ 474 */
export const PLANCHE_FORD_TRANSIT_L2H2 = '/carrosserie/ford-transit-l2h2.png'

function Croix({ x, y, ancien, vbW, vbH }) {
  const cx = x * vbW
  const cy = y * vbH
  const s = Math.min(vbW, vbH) * 0.018
  return (
    <g pointerEvents="none">
      <line x1={cx - s} y1={cy - s} x2={cx + s} y2={cy + s}
        stroke={ancien ? '#8B1A2B' : '#C8435A'} strokeWidth={s * 0.35} strokeLinecap="round" />
      <line x1={cx + s} y1={cy - s} x2={cx - s} y2={cy + s}
        stroke={ancien ? '#8B1A2B' : '#C8435A'} strokeWidth={s * 0.35} strokeLinecap="round" />
    </g>
  )
}

/**
 * Une seule planche = le SVG/PNG fourni (4 vues déjà dessinées).
 * Les marques stockent { x, y } en fraction 0–1 de la planche (vue = 'planche').
 */
export function FordTransitL2H2({ marks = [], onAddMark, disabled }) {
  const vbW = 1024
  const vbH = 528

  function handle(e) {
    if (disabled || !onAddMark) return
    const svg = e.currentTarget
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return
    const local = pt.matrixTransform(ctm.inverse())
    const x = Math.min(1, Math.max(0, local.x / vbW))
    const y = Math.min(1, Math.max(0, local.y / vbH))
    onAddMark({ vue: 'planche', x, y })
  }

  // Compat : anciennes marques par vue → ignorées ici si pas en coords planche
  const marksPlanche = (marks || []).filter(m => m.vue === 'planche' || (m.x <= 1 && m.y <= 1 && m.vue == null))

  return (
    <div className="ha-carros-planche">
      <svg
        viewBox={`0 0 ${vbW} ${vbH}`}
        className="ha-carros-svg"
        role="img"
        aria-label="Ford Transit L2H2 — 4 vues carrosserie"
        onClick={handle}
        style={{ touchAction: 'manipulation', cursor: disabled ? 'default' : 'crosshair' }}
      >
        <image
          href={PLANCHE_FORD_TRANSIT_L2H2}
          xlinkHref={PLANCHE_FORD_TRANSIT_L2H2}
          x="0"
          y="0"
          width={vbW}
          height={vbH}
          preserveAspectRatio="xMidYMid meet"
        />
        {marksPlanche.map((mk, i) => (
          <Croix key={mk.id || i} x={mk.x} y={mk.y} ancien={!!mk.ancien} vbW={vbW} vbH={vbH} />
        ))}
      </svg>
      <style>{`
        .ha-carros-planche {
          background: #fff;
          border: 1px solid var(--border, #E3EBEC);
          border-radius: 10px;
          padding: 6px;
          overflow: hidden;
        }
        .ha-carros-svg {
          width: 100%;
          height: auto;
          display: block;
          background: #fff;
          border-radius: 6px;
        }
      `}</style>
    </div>
  )
}

export function CarrosserieParSchema({ schemaId, ...props }) {
  if (schemaId === 'ford_transit_l2h2') return <FordTransitL2H2 {...props} />
  return null
}
