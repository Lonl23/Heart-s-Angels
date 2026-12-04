/**
 * Check carrosserie — 4 vues du dessin Transit + zones cliquables (hachurées / panneaux).
 */
import imgGauche from '@/assets/carrosserie/vue-gauche.png'
import imgDroit from '@/assets/carrosserie/vue-droit.png'
import imgAvant from '@/assets/carrosserie/vue-avant.png'
import imgArriere from '@/assets/carrosserie/vue-arriere.png'
import { VUES_FORD_TRANSIT_L2H2, ORDRE_VUES, centreZone } from './fordTransitZones'

const IMAGES = {
  gauche: imgGauche,
  droit: imgDroit,
  avant: imgAvant,
  arriere: imgArriere,
}

function CroixSurZone({ zone, ancien }) {
  const c = centreZone(zone)
  const color = ancien ? '#8B1A2B' : '#C8435A'
  return (
    <span
      aria-hidden
      style={{
        position: 'absolute',
        left: `${c.x * 100}%`,
        top: `${c.y * 100}%`,
        width: 28,
        height: 28,
        marginLeft: -14,
        marginTop: -14,
        pointerEvents: 'none',
        color,
        fontSize: 28,
        fontWeight: 900,
        lineHeight: '28px',
        textAlign: 'center',
        textShadow: '0 0 3px #fff, 0 0 3px #fff',
        userSelect: 'none',
      }}
    >
      ×
    </span>
  )
}

function VueCarrosserie({
  vueId,
  marks,
  onToggleZone,
  disabled,
}) {
  const def = VUES_FORD_TRANSIT_L2H2[vueId]
  const img = IMAGES[vueId]
  const byZone = new Map()
  for (const m of marks || []) {
    if (m.vue === vueId && m.zoneId) byZone.set(m.zoneId, m)
  }

  return (
    <div className="ha-carros-vue">
      <div className="ha-carros-vue-l">{def.label}</div>
      <div className="ha-carros-hit" style={{ cursor: disabled ? 'default' : 'pointer' }}>
        <img src={img} alt={def.label} draggable={false} />
        {def.zones.map(z => {
          const mk = byZone.get(z.id)
          const on = !!mk
          return (
            <button
              key={z.id}
              type="button"
              className={'ha-carros-zone' + (on ? ' is-on' : '')}
              disabled={disabled}
              title={z.label + (on ? ' — endommagé' : '')}
              aria-pressed={on}
              aria-label={`${z.label}${on ? ' endommagé' : ''}`}
              style={{
                left: `${z.x * 100}%`,
                top: `${z.y * 100}%`,
                width: `${z.w * 100}%`,
                height: `${z.h * 100}%`,
              }}
              onClick={() => onToggleZone?.({ vue: vueId, zone: z, mark: mk })}
            />
          )
        })}
        {def.zones.map(z => {
          const mk = byZone.get(z.id)
          if (!mk) return null
          return <CroixSurZone key={`x-${z.id}`} zone={z} ancien={!!mk.ancien} />
        })}
      </div>
    </div>
  )
}

export function FordTransitL2H2({ marks = [], onToggleZone, disabled }) {
  return (
    <div className="ha-carros-grid">
      {ORDRE_VUES.map(id => (
        <VueCarrosserie
          key={id}
          vueId={id}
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
        .ha-carros-hit {
          position: relative;
          width: 100%;
          border-radius: 6px;
          overflow: hidden;
          background: #fafafa;
          touch-action: manipulation;
        }
        .ha-carros-hit img {
          width: 100%;
          height: auto;
          display: block;
          user-select: none;
          pointer-events: none;
        }
        .ha-carros-zone {
          position: absolute;
          margin: 0;
          padding: 0;
          border: 1.5px dashed transparent;
          border-radius: 4px;
          background: transparent;
          cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .ha-carros-zone:not(:disabled):active,
        .ha-carros-zone:not(:disabled):hover {
          background: rgba(200, 67, 90, 0.12);
          border-color: rgba(200, 67, 90, 0.45);
        }
        .ha-carros-zone.is-on {
          background: rgba(200, 67, 90, 0.16);
          border-color: rgba(200, 67, 90, 0.55);
        }
        .ha-carros-zone:disabled {
          cursor: default;
        }
      `}</style>
    </div>
  )
}

export function CarrosserieParSchema({ schemaId, ...props }) {
  if (schemaId === 'ford_transit_l2h2') return <FordTransitL2H2 {...props} />
  return null
}
