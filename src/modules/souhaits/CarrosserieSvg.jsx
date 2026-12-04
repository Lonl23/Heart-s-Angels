/**
 * Vues carrosserie interactives — Ford Transit L2H2 (plaque 2 BNZ 474).
 * Clic / toucher = croix de dégât. Les marques antérieures restent visibles.
 */

const STROKE = '#1a1a1a'
const ZONE = 'rgba(120,120,120,0.12)'
const ZONE_STROKE = '#888'

function Croix({ x, y, ancien }) {
  const s = 7
  return (
    <g pointerEvents="none">
      <line x1={x - s} y1={y - s} x2={x + s} y2={y + s}
        stroke={ancien ? '#8B1A2B' : '#C8435A'} strokeWidth="2.4" strokeLinecap="round" />
      <line x1={x + s} y1={y - s} x2={x - s} y2={y + s}
        stroke={ancien ? '#8B1A2B' : '#C8435A'} strokeWidth="2.4" strokeLinecap="round" />
    </g>
  )
}

function VueCadre({ titre, children, viewBox, marks, onTap, disabled }) {
  function handle(e) {
    if (disabled || !onTap) return
    const svg = e.currentTarget
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const ctm = svg.getScreenCTM()
    if (!ctm) return
    const local = pt.matrixTransform(ctm.inverse())
    onTap({ x: local.x, y: local.y })
  }
  return (
    <div className="ha-carros-vue">
      <div className="ha-carros-vue-l">{titre}</div>
      <svg
        viewBox={viewBox}
        className="ha-carros-svg"
        role="img"
        aria-label={titre}
        onClick={handle}
        style={{ touchAction: 'manipulation', cursor: disabled ? 'default' : 'crosshair' }}
      >
        {children}
        {(marks || []).map((mk, i) => (
          <Croix key={mk.id || i} x={mk.x} y={mk.y} ancien={!!mk.ancien} />
        ))}
      </svg>
    </div>
  )
}

/** Profil latéral (gauche = conducteur). mirroir = true pour côté droit. */
function ProfilTransit({ mirroir }) {
  const t = mirroir ? 'translate(310,0) scale(-1,1)' : undefined
  return (
    <g transform={t} fill="none" stroke={STROKE} strokeWidth="1.6" strokeLinejoin="round">
      {/* caisse */}
      <path d="M28 78 L28 42 Q28 28 48 28 L210 28 Q230 28 238 42 L255 70 L255 98 L28 98 Z" />
      {/* toit / cabine */}
      <path d="M48 28 L48 42 L95 42 L95 28" />
      <path d="M95 28 L95 42 L155 42 L155 28" />
      <path d="M155 28 L155 42 L210 42 L210 28" />
      {/* fenêtres */}
      <rect x="52" y="32" width="38" height="22" rx="1.5" />
      <rect x="100" y="32" width="48" height="22" rx="1.5" />
      <rect x="160" y="32" width="45" height="22" rx="1.5" />
      {/* portes / panneaux (zones hachurées) */}
      <rect x="48" y="58" width="44" height="36" fill={ZONE} stroke={ZONE_STROKE} strokeDasharray="3 2" />
      <rect x="98" y="58" width="54" height="36" fill={ZONE} stroke={ZONE_STROKE} strokeDasharray="3 2" />
      <rect x="158" y="58" width="52" height="36" fill={ZONE} stroke={ZONE_STROKE} strokeDasharray="3 2" />
      {/* roues */}
      <circle cx="78" cy="98" r="14" fill="#fff" />
      <circle cx="78" cy="98" r="7" />
      <circle cx="210" cy="98" r="14" fill="#fff" />
      <circle cx="210" cy="98" r="7" />
      {/* rétroviseur */}
      <path d="M28 48 L14 44 L14 56 L28 54" />
      {/* phare avant */}
      <path d="M28 70 L22 70 L22 82 L28 82" />
    </g>
  )
}

function AvantTransit() {
  return (
    <g fill="none" stroke={STROKE} strokeWidth="1.6" strokeLinejoin="round">
      {/* carrosserie */}
      <path d="M40 40 L50 28 L150 28 L160 40 L168 78 L168 108 L32 108 L32 78 Z" />
      {/* pare-brise */}
      <path d="M54 42 L58 34 L142 34 L146 42 L146 62 L54 62 Z" fill="rgba(180,210,230,0.25)" />
      {/* calandre / logo */}
      <ellipse cx="100" cy="78" rx="18" ry="10" />
      <rect x="70" y="88" width="60" height="12" rx="2" fill={ZONE} stroke={ZONE_STROKE} strokeDasharray="3 2" />
      {/* phares */}
      <ellipse cx="48" cy="82" rx="10" ry="7" fill={ZONE} />
      <ellipse cx="152" cy="82" rx="10" ry="7" fill={ZONE} />
      {/* rétros */}
      <rect x="18" y="48" width="16" height="10" rx="2" />
      <rect x="166" y="48" width="16" height="10" rx="2" />
      {/* zones ailes */}
      <path d="M36 70 L44 55 L54 55 L48 88 L36 88 Z" fill={ZONE} stroke={ZONE_STROKE} strokeDasharray="3 2" />
      <path d="M164 70 L156 55 L146 55 L152 88 L164 88 Z" fill={ZONE} stroke={ZONE_STROKE} strokeDasharray="3 2" />
    </g>
  )
}

function ArriereTransit() {
  return (
    <g fill="none" stroke={STROKE} strokeWidth="1.6" strokeLinejoin="round">
      <path d="M40 30 L160 30 L168 50 L168 112 L32 112 L32 50 Z" />
      {/* vitres portes */}
      <rect x="48" y="38" width="48" height="28" rx="1.5" fill="rgba(180,210,230,0.25)" />
      <rect x="104" y="38" width="48" height="28" rx="1.5" fill="rgba(180,210,230,0.25)" />
      {/* portes bas (zones hachurées en chevron) */}
      <path d="M48 72 L100 72 L100 108 L48 108 Z" fill={ZONE} stroke={ZONE_STROKE} strokeDasharray="3 2" />
      <path d="M100 72 L152 72 L152 108 L100 108 Z" fill={ZONE} stroke={ZONE_STROKE} strokeDasharray="3 2" />
      <path d="M74 78 L100 100 L126 78" stroke={ZONE_STROKE} strokeWidth="1" opacity="0.5" />
      {/* feux */}
      <rect x="36" y="70" width="10" height="22" rx="1" fill={ZONE} />
      <rect x="154" y="70" width="10" height="22" rx="1" fill={ZONE} />
      {/* plaque */}
      <rect x="78" y="96" width="44" height="12" rx="1.5" />
    </g>
  )
}

export function FordTransitL2H2({ marks = [], onAddMark, disabled }) {
  const byVue = (vue) => (marks || []).filter(m => m.vue === vue)
  return (
    <div className="ha-carros-grid">
      <VueCadre
        titre="Côté gauche (conducteur)"
        viewBox="0 0 280 120"
        marks={byVue('gauche')}
        disabled={disabled}
        onTap={({ x, y }) => onAddMark?.({ vue: 'gauche', x, y })}
      >
        <ProfilTransit mirroir={false} />
      </VueCadre>
      <VueCadre
        titre="Côté droit (passager)"
        viewBox="0 0 280 120"
        marks={byVue('droit')}
        disabled={disabled}
        onTap={({ x, y }) => onAddMark?.({ vue: 'droit', x, y })}
      >
        <ProfilTransit mirroir />
      </VueCadre>
      <VueCadre
        titre="Avant"
        viewBox="0 0 200 130"
        marks={byVue('avant')}
        disabled={disabled}
        onTap={({ x, y }) => onAddMark?.({ vue: 'avant', x, y })}
      >
        <AvantTransit />
      </VueCadre>
      <VueCadre
        titre="Arrière"
        viewBox="0 0 200 130"
        marks={byVue('arriere')}
        disabled={disabled}
        onTap={({ x, y }) => onAddMark?.({ vue: 'arriere', x, y })}
      >
        <ArriereTransit />
      </VueCadre>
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
          padding: 8px 8px 4px;
        }
        .ha-carros-vue-l {
          font-size: 12.5px;
          font-weight: 700;
          color: var(--heading, #0E4A5A);
          margin-bottom: 4px;
        }
        .ha-carros-svg {
          width: 100%;
          height: auto;
          display: block;
          background: #fafafa;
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
