import { Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import MesMissions from './MesMissionsDemo'

function BandeauDemo() {
  const loc = useLocation()
  if (loc.pathname.includes('/missions/') && loc.search.includes('volet=statuts')) return null
  return (
    <div
      style={{
        background: '#e6f1fb',
        color: '#185fa5',
        borderBottom: '1px solid #b5d4f0',
        padding: '8px 14px',
        fontSize: 12.5,
        fontWeight: 650,
        lineHeight: 1.35,
      }}
    >
      Démo soirée — interface identique à « Mes souhaits » (Camille / formation).
      Aucun compte · progression uniquement sur ce téléphone · rien n’est partagé.
      {' '}
      <Link to="/" style={{ color: '#0e4a5a' }}>Accueil</Link>
    </div>
  )
}

function Accueil() {
  return (
    <div style={{ padding: 'clamp(16px,3vw,28px)', maxWidth: 560, margin: '0 auto' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16 }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12, background: '#0E4A5A', color: '#fff',
          display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14,
        }}
        >
          HA
        </div>
        <div>
          <div style={{ fontWeight: 700, color: 'var(--heading)' }}>Heart&apos;s Angels</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Démo Mes souhaits · autonome</div>
        </div>
      </div>
      <h1 style={{ fontSize: '1.55rem', color: 'var(--heading)', margin: '0 0 10px' }}>
        Démo — souhait Camille
      </h1>
      <p style={{ fontSize: 14.5, color: 'var(--text-2)', lineHeight: 1.45, marginTop: 0 }}>
        Même écrans que l’application (liste Mes souhaits → menu mission → récap, rapport médical, contacts, statuts terrain).
        Données fictives de formation ; rien n’est envoyé ni enregistré dans l’application officielle Heart&apos;s Angels.
      </p>
      <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.45, marginTop: 0 }}>
        Prise en main uniquement : progression sur ce téléphone (localStorage). Aucune écriture vers la base, les e-mails ou la flotte réelles.
      </p>
      <Link
        to="/app/missions"
        style={{
          display: 'block',
          textAlign: 'center',
          textDecoration: 'none',
          background: 'var(--accent)',
          color: '#fff',
          fontWeight: 700,
          padding: '12px 16px',
          borderRadius: 12,
          marginTop: 8,
        }}
      >
        Ouvrir Mes souhaits
      </Link>
      <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 14 }}>
        Chaque téléphone avance seul. Pour recommencer : dans Statuts, utilisez « Rejouer » / recommencer la démo comme dans l’app.
      </p>
    </div>
  )
}

export default function DemoApp() {
  return (
    <div className="ha-shell" style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <BandeauDemo />
      <div className="ha-shell-main" style={{ flex: 1, overflow: 'auto', background: 'var(--bg)' }}>
        <Routes>
          <Route path="/" element={<Accueil />} />
          <Route path="/app/missions" element={<MesMissions />} />
          <Route path="/app/missions/:id" element={<MesMissions />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  )
}
