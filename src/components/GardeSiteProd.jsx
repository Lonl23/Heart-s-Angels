import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import PageMaintenance from '@/components/PageMaintenance'
import { estSiteOfficielProd, MESSAGE_SITE_PROD_DEFAUT } from '@/lib/siteHote'
import { siteProdDeverrouilleLocalement, effacerDeverrouillageSiteProd } from '@/lib/pinSiteProd'

/**
 * Coupe toute l’appli sur app.heartsangels.be dès que l’IT active HS.
 * Chaque nouvel épisode HS annule un ancien PIN local — tout le monde s’arrête.
 * Seul un PIN saisi pendant la coupure en cours repasse.
 */
export default function GardeSiteProd({ children }) {
  const auth = useAuth()
  const loc = useLocation()
  const [ouvert, setOuvert] = useState(true)
  // Ne pas faire confiance à un vieux PIN au premier rendu.
  const [pinOk, setPinOk] = useState(false)
  const [tick, setTick] = useState(0)
  const etaitOuvertRef = useRef(true)
  const connuFermeRef = useRef(false)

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
        etaitOuvertRef.current = true
        connuFermeRef.current = false
        return
      }
      // Passage ouvert → HS (ou 1er chargement alors que déjà HS) : tout couper.
      if (etaitOuvertRef.current) {
        effacerDeverrouillageSiteProd()
        setPinOk(false)
      } else {
        setPinOk(siteProdDeverrouilleLocalement())
      }
      etaitOuvertRef.current = false
      connuFermeRef.current = true
      setOuvert(false)
      auth.reloadModulesMaintenance?.()
    }

    function lire() {
      supabase.rpc('site_prod_ouvert').then(({ data, error }) => {
        if (!alive) return
        if (error) {
          // Fail-open seulement si on n’a pas encore confirmé un HS.
          if (!connuFermeRef.current) setOuvert(true)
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
