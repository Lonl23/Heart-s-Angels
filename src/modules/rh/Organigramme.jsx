import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Empty, Loading, Btn } from '@/components/ui'
import { imprimerApercuIframe } from '@/modules/souhaits/documentA4'
import { arbrePlace } from './organigrammeArbre'
import OrganigrammeArbre from './OrganigrammeArbre'
import { ouvrirOrganigrammePdf, telechargerOrganigramme } from './organigrammeExport'

export default function Organigramme() {
  const { peutGererApp } = useAuth()
  const [gens, setGens] = useState(null)
  const [liens, setLiens] = useState([])
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [apercu, setApercu] = useState(null)
  const apercuRef = useRef(null)

  useEffect(() => {
    Promise.all([
      supabase.from('profiles').select('id,prenom,nom,email,telephone,fiche,actif').neq('role', 'partenaire').eq('actif', true),
      supabase.from('organigramme').select('profile_id,n1_id,ordre,n1_volontaires'),
    ]).then(([profils, places]) => {
      if (profils.error) setErr(profils.error.message)
      else if (places.error) setErr(places.error.message)
      setGens(profils.data || [])
      setLiens(places.data || [])
    })
  }, [])

  useEffect(() => {
    document.body.classList.toggle('ha-fiche-ouverte', !!apercu)
    return () => document.body.classList.remove('ha-fiche-ouverte')
  }, [apercu])

  const arbre = useMemo(() => (gens ? arbrePlace(gens, liens) : []), [gens, liens])

  async function imprimer() {
    if (!arbre.length || busy) return
    setBusy(true)
    try {
      await ouvrirOrganigrammePdf(arbre, setApercu)
    } catch (e) {
      setErr(e.message || 'Export impossible.')
    }
    setBusy(false)
  }

  async function telecharger() {
    if (!arbre.length || busy) return
    setBusy(true)
    try {
      await telechargerOrganigramme(arbre)
    } catch (e) {
      setErr(e.message || 'Téléchargement impossible.')
    }
    setBusy(false)
  }

  if (gens === null) return <Page title="Organigramme"><Loading /></Page>

  return (
    <Page
      title="Organigramme"
      subtitle="Le volontaire est le N. La personne juste au-dessus de lui est le N+1, celle encore au-dessus le N+2. Le téléphone et l’e-mail servent à les joindre. Les titres sont féminisés lorsque la civilité de la fiche est Madame."
    >
      {err && <div style={{ color: '#A32D2D', fontSize: 13, marginBottom: 10 }}>{err}</div>}
      {arbre.length === 0 ? (
        <Empty
          title="Organigramme à composer"
          hint="Les personnes et leur N+1 sont choisis dans IT, à partir des rôles des fiches."
          action={peutGererApp() ? <Link to="/app/it/organigramme">Composer dans IT ›</Link> : null}
        />
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
            <Btn onClick={imprimer} disabled={busy}>{busy ? 'Préparation…' : 'Imprimer / PDF'}</Btn>
            <Btn kind="soft" onClick={telecharger} disabled={busy}>Télécharger</Btn>
            {peutGererApp() && (
              <Link to="/app/it/organigramme" style={{ fontSize: 13.5, marginLeft: 4 }}>Modifier dans IT ›</Link>
            )}
          </div>
          <OrganigrammeArbre arbre={arbre} />
        </>
      )}

      {apercu && (
        <div className="ha-fiche-apercu">
          <div className="ha-fiche-apercu-bar no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Btn kind="soft" onClick={() => setApercu(null)}>← Retour à l’organigramme</Btn>
            <Btn onClick={() => imprimerApercuIframe(apercuRef.current)}>🖨 Imprimer / PDF</Btn>
            <Btn kind="soft" onClick={telecharger}>Télécharger</Btn>
          </div>
          <iframe ref={apercuRef} title="Organigramme" srcDoc={apercu} />
        </div>
      )}
    </Page>
  )
}
