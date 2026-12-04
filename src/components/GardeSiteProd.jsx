import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import PageMaintenance from '@/components/PageMaintenance'
import { estSiteOfficielProd, MESSAGE_SITE_PROD_DEFAUT } from '@/lib/siteHote'
import { siteProdDeverrouilleLocalement, effacerDeverrouillageSiteProd } from '@/lib/pinSiteProd'

/**
 * Coupe toute l’appli sur app.heartsangels.be dès que l’IT active HS.
 * Interrupt immédiat (Realtime + poll). Seul un PIN informatique valide passe.
 */
export default function GardeSiteProd({ children }) {
  const auth = useAuth()
  const loc = useLocation()
  const [ouvert, setOuvert] = useState(true)
  const [pinOk, setPinOk] = useState(() => siteProdDeverrouilleLocalement())
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!estSiteOfficielProd()) {
      setOuvert(true)
      return undefined
    }
    let alive = true

    function appliquer(estOuvert) {
      if (!alive) return
      if (estOuvert) {
        effacerDeverrouillageSiteProd()
        setPinOk(false)
        setOuvert(true)
        return
      }
      // HS : coupe tout de suite ; PIN seulement s’il a été saisi pendant CETTE coupure.
      setPinOk(siteProdDeverrouilleLocalement())
      setOuvert(false)
      auth.reloadModulesMaintenance?.()
    }

    function lire() {
      supabase.rpc('site_prod_ouvert').then(({ data, error }) => {
        if (!alive) return
        if (error) {
          setOuvert(true)
          return
        }
        appliquer(data !== false)
      })
    }

    lire()
    const id = window.setInterval(lire, 5_000)

    const channel = supabase
      .channel('garde-site-prod')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_modules_maintenance', filter: 'module_key=eq.site_prod' },
        (payload) => {
          const row = payload.new || payload.old
          if (!row) {
            lire()
            return
          }
          // actif=true → ouvert ; actif=false → HS immédiat
          appliquer(row.actif !== false)
        },
      )
      .subscribe()

    return () => {
      alive = false
      window.clearInterval(id)
      supabase.removeChannel(channel)
    }
  }, [loc.pathname, auth.modulesMaintenance?.site_prod?.actif, tick])

  if (!estSiteOfficielProd()) return children
  if (ouvert) return children
  if (pinOk) return children

  const cheminLogin = loc.pathname.startsWith('/login')
    || loc.pathname.startsWith('/mot-de-passe-oublie')
    || loc.pathname.startsWith('/reinitialiser-mot-de-passe')
  if (cheminLogin) return children

  const msg = auth.messageMaintenance?.('site_prod') || MESSAGE_SITE_PROD_DEFAUT
  return (
    <PageMaintenance
      titre="Site officiel"
      message={msg}
      accesPinSiteProd
      onDeverrouille={() => {
        setPinOk(true)
        setTick(n => n + 1)
      }}
    />
  )
}
