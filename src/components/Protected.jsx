import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import ChangePassword from '@/pages/ChangePassword'
import { moduleAutorise, doitVoirMaintenance, doitVoirMaintenanceSiteProd, cleMaintenance, DEPARTEMENTS } from '@/navigation'
import { PorteDeuxFacteurs } from '@/components/DeuxFacteurs'
import PageMaintenance from '@/components/PageMaintenance'
import { estSiteOfficielProd, MESSAGE_SITE_PROD_DEFAUT } from '@/lib/siteHote'
import { siteProdDeverrouilleLocalement } from '@/lib/pinSiteProd'

function siteProdBloque(auth) {
  if (!estSiteOfficielProd()) return false
  if (!doitVoirMaintenanceSiteProd(auth)) return false
  if (siteProdDeverrouilleLocalement()) return false
  return true
}

function EcranSiteProdFerme({ auth }) {
  const [, tick] = useState(0)
  return (
    <PageMaintenance
      titre="Site officiel"
      message={auth.messageMaintenance?.('site_prod') || MESSAGE_SITE_PROD_DEFAUT}
      accesPinSiteProd
      onDeverrouille={() => tick(n => n + 1)}
    />
  )
}

function Splash({ text }) {
  return <div className="ha-shell" style={{ display:'grid', placeItems:'center', color:'var(--text-muted)', fontFamily:'DM Sans,sans-serif' }}>{text}</div>
}

// Réservé au personnel interne
export function RequireStaff({ children }) {
  const auth = useAuth()
  const { session, loading, can, profile } = auth
  const loc = useLocation()
  // Déjà identifié : ne jamais démonter Layout (rafraîchissement de jeton / onglet).
  if (profile && session && can('staff')) {
    if (siteProdBloque(auth)) return <EcranSiteProdFerme auth={auth} />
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
    if (siteProdBloque(auth)) return <EcranSiteProdFerme auth={auth} />
    return <PorteDeuxFacteurs>{children}</PorteDeuxFacteurs>
  }
  if (loading || (session && !profile)) return <Splash text="Chargement…" />
  if (!session) return <Navigate to="/login/partenaire" replace />
  if (profile?.role === 'partenaire') return <Navigate to="/login/partenaire" replace />
  if (!can('partenaire')) return <Navigate to="/app" replace />
  return children
}
