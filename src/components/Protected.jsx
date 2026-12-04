import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import ChangePassword from '@/pages/ChangePassword'
import { moduleAutorise, doitVoirMaintenance, cleMaintenance, DEPARTEMENTS } from '@/navigation'
import { PorteDeuxFacteurs } from '@/components/DeuxFacteurs'
import PageMaintenance from '@/components/PageMaintenance'

function Splash({ text }) {
  return <div className="ha-shell" style={{ display:'grid', placeItems:'center', color:'var(--text-muted)', fontFamily:'DM Sans,sans-serif' }}>{text}</div>
}

// Réservé au personnel interne
export function RequireStaff({ children }) {
  const auth = useAuth()
  const { session, loading, can, profile } = auth
  const loc = useLocation()
  // Déjà identifié : ne jamais démonter Layout (rafraîchissement de jeton / onglet).
  // Coupe site_prod : uniquement via GardeSiteProd (App.jsx) — évite un 2e bypass PIN.
  if (profile && session && can('staff')) {
    if (profile.doit_changer_mdp) return <ChangePassword />
    return <PorteDeuxFacteurs>{children}</PorteDeuxFacteurs>
  }
  if (loading || (session && !profile)) return <Splash text="Chargement…" />
  if (!session) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  if (!can('staff')) return <Navigate to="/partenaire" replace />
  return children
}

function libelleModule(feature) {
  for (const d of DEPARTEMENTS) {
    const m = d.modules.find(x => x.key === feature)
    if (m) return m.label
  }
  return null
}

// Module interne : masqué si le volontaire n'a pas le droit de l'ouvrir.
// En maintenance : page d’attente pour tous sauf l’équipe informatique.
export function RequireAcces({ feature, children }) {
  const auth = useAuth()
  if (auth.loading && !auth.profile) return <Splash text="Chargement…" />
  if (!moduleAutorise(feature, auth)) return <Navigate to="/app" replace />
  if (doitVoirMaintenance(feature, auth)) {
    return (
      <PageMaintenance
        titre={libelleModule(feature)}
        message={auth.messageMaintenance?.(cleMaintenance(feature))}
      />
    )
  }
  return children
}

// Réservé aux partenaires
export function RequirePartenaire({ children }) {
  const auth = useAuth()
  const { session, loading, can, profile } = auth
  if (profile && session && can('partenaire')) {
    return <PorteDeuxFacteurs>{children}</PorteDeuxFacteurs>
  }
  if (loading || (session && !profile)) return <Splash text="Chargement…" />
  if (!session) return <Navigate to="/login/partenaire" replace />
  if (profile?.role === 'partenaire') return <Navigate to="/login/partenaire" replace />
  if (!can('partenaire')) return <Navigate to="/app" replace />
  return children
}
