/** Compteur circulaire (donut) façon tableau de bord flotte. */

export default function CompteurAnneau({
  titre,
  valeur,
  sous = 'Total',
  ratio = 0,
  couleur = '#F18C28',
  track = '#3A3A3A',
  taille = 148,
  urgent = false,
}) {
  const r = 38
  const circ = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(1, Number(ratio) || 0))
  const stroke = urgent ? '#C8435A' : couleur

  return (
    <div style={{
      textAlign: 'center',
      flex: '1 1 140px',
      minWidth: 132,
      maxWidth: 180,
    }}>
      <div style={{
        fontSize: 13,
        fontWeight: 650,
        color: '#5C5C5C',
        marginBottom: 8,
        letterSpacing: 0.1,
      }}>
        {titre}
      </div>
      <div style={{
        position: 'relative',
        width: taille,
        height: taille,
        margin: '0 auto',
      }}>
        <svg
          viewBox="0 0 100 100"
          width={taille}
          height={taille}
          aria-hidden
          style={{ display: 'block' }}
        >
          <g transform="rotate(-90 50 50)">
            <circle
              cx="50" cy="50" r={r}
              fill="none"
              stroke={track}
              strokeWidth="9"
            />
            <circle
              cx="50" cy="50" r={r}
              fill="none"
              stroke={stroke}
              strokeWidth="9"
              strokeDasharray={`${pct * circ} ${circ}`}
              strokeLinecap="butt"
            />
          </g>
        </svg>
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
          padding: 12,
        }}>
          <div style={{
            fontWeight: 800,
            fontSize: String(valeur).length > 9 ? 14 : String(valeur).length > 6 ? 16 : 18,
            color: '#1C1C1C',
            lineHeight: 1.15,
            letterSpacing: -0.2,
          }}>
            {valeur}
          </div>
          <div style={{
            fontSize: 11.5,
            color: '#9A9A9A',
            marginTop: 3,
            fontWeight: 500,
          }}>
            {sous}
          </div>
        </div>
      </div>
    </div>
  )
}

export function RangCompteurs({ children }) {
  return (
    <div style={{
      display: 'flex',
      flexWrap: 'wrap',
      gap: 8,
      justifyContent: 'space-around',
      alignItems: 'flex-start',
      marginTop: 12,
      padding: '8px 4px 4px',
    }}>
      {children}
    </div>
  )
}
