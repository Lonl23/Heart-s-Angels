import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import PageMaintenance from '@/components/PageMaintenance'
import { estSiteOfficielProd, MESSAGE_SITE_PROD_DEFAUT } from '@/lib/siteHote'
import { siteProdDeverrouilleLocalement, effacerDeverrouillageSiteProd } from '@/lib/pinSiteProd'

/**
 * Coupe toute l’appli sur app.heartsangels.be dès le premier chargement (avant login).
 * Chaque nouvel épisode HS annule un ancien PIN local.
 * Seul un PIN informatique (même sans session) permet de continuer.
 */
export default function GardeSiteProd({ children }) {
  const auth = useAuth()
  const loc = useLocation()
  // Sur la prod : pas d’accès tant que le RPC n’a pas dit « ouvert ».
  const [statut, setStatut] = useState(() => (estSiteOfficielProd() ? 'attente' : 'ouvert'))
  const [pinOk, setPinOk] = useState(false)
  const [tick, setTick] = useState(0)
  const etaitOuvertRef = useRef(true)

  useEffect(() => {
    if (!estSiteOfficielProd()) {
      setStatut('ouvert')
      return undefined
    }
    let alive = true

    function appliquer(estOuvert) {
      if (!alive) return
      if (estOuvert) {
        effacerDeverrouillageSiteProd()
        setPinOk(false)
        setStatut('ouvert')
        etaitOuvertRef.current = true
        return
      }
      if (etaitOuvertRef.current) {
        effacerDeverrouillageSiteProd()
        setPinOk(false)
      } else {
        setPinOk(siteProdDeverrouilleLocalement())
      }
      etaitOuvertRef.current = false
      setStatut('ferme')
      auth.reloadModulesMaintenance?.()
    }

    function lire() {
      supabase.rpc('site_prod_ouvert').then(({ data, error }) => {
        if (!alive) return
        // Erreur : ne jamais basculer vers l’app (pas de login pendant un doute HS).
        if (error) return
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
  // Démo soirée : accessible même si le site officiel est fermé (parcours hors comptes).
  if (loc.pathname.startsWith('/demo/')) return children
  if (pinOk || statut === 'ouvert') return children

  // attente ou ferme : écran maintenance avant toute connexion / navigation.
  const msg = auth.messageMaintenance?.('site_prod') || MESSAGE_SITE_PROD_DEFAUT
  return (
    <PageMaintenance
      titre="Site officiel"
      message={statut === 'attente' ? 'Vérification de la disponibilité du site…' : msg}
      accesPinSiteProd={statut === 'ferme'}
      onDeverrouille={() => {
        setPinOk(true)
        setTick(n => n + 1)
      }}
    />
  )
}
