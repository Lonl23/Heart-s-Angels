import { useState, useEffect, useRef } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { COPYRIGHT } from '@/copyright'
import { lbl, inp, Logo } from '@/components/ui'
import { FondEcran } from '@/hooks/useFondPage'
import BadgeBeta from '@/components/BadgeBeta'
import { estSiteOfficielProd, MESSAGE_SITE_PROD_DEFAUT } from '@/lib/siteHote'

export default function Login() {
  const { session, can, loading, profile } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const partenaire = loc.pathname.startsWith('/login/partenaire')
  const [institution, setInstitution] = useState('')
  const [email, setEmail] = useState('')
  const [pwd, setPwd] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [sessionExpiree, setSessionExpiree] = useState(() => {
    try {
      if (sessionStorage.getItem('ha_session_expiree') === '1') {
        sessionStorage.removeItem('ha_session_expiree')
        return true
      }
    } catch { /* */ }
    return false
  })
  const [accesBloque, setAccesBloque] = useState(() => {
    try {
      if (sessionStorage.getItem('ha_acces_bloque') === '1') {
        sessionStorage.removeItem('ha_acces_bloque')
        return true
      }
    } catch { /* */ }
    return false
  })
  const pendingPartenaire = useRef(false)
  const [prodFerme, setProdFerme] = useState(false)

  useEffect(() => {
    if (!estSiteOfficielProd()) return undefined
    let alive = true
    supabase.rpc('site_prod_ouvert').then(({ data }) => {
      if (alive) setProdFerme(data === false)
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    import('@/pages/MotDePasseOublie')
    import('@/pages/ReinitialiserMotDePasse')
    import('@/pages/Inscription')
    import('@/pages/DemandePartenaire')
    import('@/pages/DemandeSouhait')
    if (partenaire) import('@/pages/PartenairePortail')
    else {
      import('@/pages/Dashboard')
      import('@/modules/souhaits/Souhaits')
    }
  }, [partenaire])

  useEffect(() => {
    if (loading || !session) return
    if (partenaire) {
      if (pendingPartenaire.current) return
      if (can('partenaire')) { nav('/partenaire', { replace:true }); return }
      return
    }
    if (can('partenaire')) { nav('/login/partenaire', { replace:true }); return }
    const from = loc.state?.from
    nav(typeof from === 'string' && from.startsWith('/app') ? from : '/app', { replace:true })
  }, [session, loading, partenaire, profile])

  async function submit(e) {
    e.preventDefault(); setErr(null); setBusy(true)
    if (partenaire) {
      const nom = institution.trim()
      if (!nom) { setErr('Indiquez le nom de l’institution.'); setBusy(false); return }
      pendingPartenaire.current = true
      const { error } = await supabase.auth.signInWithPassword({ email, password: pwd })
      if (error) {
        pendingPartenaire.current = false
        setBusy(false)
        setErr('Identifiants incorrects. Ce n’est pas le mot de passe de l’espace ASBL.')
        return
      }
      const { data: v } = await supabase.rpc('confirmer_session_partenaire', { p_nom_institution: nom })
      if (!v?.ok) {
        pendingPartenaire.current = false
        await supabase.auth.signOut()
        setBusy(false)
        setErr('Identifiants incorrects. Vérifiez le nom exact de l’institution.')
        return
      }
      pendingPartenaire.current = false
      setBusy(false)
      nav('/partenaire', { replace:true })
      return
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password: pwd })
    if (error) { setBusy(false); setErr('Identifiants incorrects.'); return }
    const { data: p } = await supabase.from('profiles').select('role').eq('id', (await supabase.auth.getUser()).data.user?.id).maybeSingle()
    if (p?.role === 'partenaire') {
      await supabase.auth.signOut()
      setBusy(false)
      setErr('Utilisez l’accès partenaire (nom de l’institution + e-mail + mot de passe).')
      return
    }
    setBusy(false)
  }

  return (
    <FondEcran page="login" className="ha-login">
      <div className="ha-login-carte">
        <Logo size={88} className="ha-login-logo" />
        <p style={{ textAlign:'center', color:'var(--text-muted)', fontSize:13.5, marginBottom:6, display:'flex', justifyContent:'center', alignItems:'center', gap:8 }}>
          {partenaire ? 'Espace partenaires' : 'Espace de gestion'}
          <BadgeBeta />
        </p>
        {partenaire && (
          <p style={{ textAlign:'center', color:'var(--text-2)', fontSize:12.5, margin:'0 0 18px', lineHeight:1.45 }}>
            Encodez une demande de souhait et suivez son avancement.
          </p>
        )}
        {!partenaire && <div style={{ height:8 }} />}
        {prodFerme && (
          <div className="ha-flash ha-flash-warn" style={{ marginBottom:14 }}>
            {MESSAGE_SITE_PROD_DEFAUT}
            {' '}Connexion réservée à l’informatique pour rouvrir le site (ou utilisez la bêta).
          </div>
        )}
        {loc.state?.info && (
          <div className="ha-flash ha-flash-ok" style={{ marginBottom:14 }}>{loc.state.info}</div>
        )}
        {(sessionExpiree || loc.state?.sessionExpiree) && (
          <div className="ha-flash ha-flash-warn" style={{ marginBottom:14 }}>
            Plus de 30 minutes sans utilisation — retapez votre mot de passe, puis le code de vérification.
          </div>
        )}
        {accesBloque && (
          <div className="ha-flash ha-flash-err" style={{ marginBottom:14 }}>
            Accès bloqué pour ce compte ou cet appareil. Contactez la présidence ou l’informatique.
          </div>
        )}
        {partenaire && session && !can('partenaire') && !loading && (
          <div className="ha-flash ha-flash-warn" style={{ marginBottom:14 }}>
            Vous êtes déjà connecté à l’espace ASBL. Déconnectez-vous avant d’entrer comme partenaire — le mot de passe n’est pas le même.
            <button type="button" onClick={async () => { await supabase.auth.signOut(); setErr(null) }}
              style={{ display:'block', marginTop:10, padding:'8px 12px', background:'transparent', border:'1.5px solid var(--accent)', borderRadius:10, color:'var(--accent)', fontSize:13, fontWeight:600, cursor:'pointer', width:'100%' }}>
              Déconnexion
            </button>
          </div>
        )}
        <form onSubmit={submit} className="ha-login-form">
          {partenaire && (
            <div>
              <label style={lbl}>Nom de l’institution</label>
              <input value={institution} onChange={e=>setInstitution(e.target.value)} autoComplete="organization" required style={inp} />
            </div>
          )}
          <div>
            <label style={lbl}>{partenaire ? 'Adresse e-mail professionnelle' : 'Adresse e-mail'}</label>
            <input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username" required style={inp} />
          </div>
          <div>
            <label style={lbl}>Mot de passe</label>
            <input type="password" value={pwd} onChange={e=>setPwd(e.target.value)} autoComplete="current-password" required style={inp} />
          </div>
          {err && <div className="ha-flash ha-flash-err" style={{ marginBottom:0 }}>{err}</div>}
          <button type="submit" disabled={busy} style={{ padding:12, background:'var(--accent)', color:'#fff', border:'none', borderRadius:10, fontSize:14, fontWeight:600 }}>{busy?'Connexion…':'Se connecter'}</button>
        </form>
        {!partenaire && (
          <div style={{ textAlign:'center', marginTop:12 }}>
            <Link to="/mot-de-passe-oublie" style={{ fontSize:13, color:'var(--accent)', fontWeight:600 }}>Mot de passe oublié ?</Link>
          </div>
        )}

        {partenaire ? (
          <div style={{ textAlign:'center', marginTop:16 }}>
            <Link to="/login/partenaire/demande" style={{ fontSize:13, color:'var(--accent)', fontWeight:600 }}>Demander à devenir partenaire</Link>
            <div style={{ marginTop:10 }}>
              <Link to="/inscription/partenaire" style={{ fontSize:13, color:'var(--text-muted)' }}>J’ai un lien d’activation</Link>
            </div>
            <div style={{ marginTop:10 }}>
              <Link to="/login" style={{ fontSize:13, color:'var(--text-muted)' }}>← Accès personnel ASBL</Link>
            </div>
          </div>
        ) : (
          <>
            <Link to="/login/partenaire" style={{
              display:'block', textAlign:'center', marginTop:12, padding:'11px 12px',
              border:'1.5px solid var(--accent)', borderRadius:10, color:'var(--accent)',
              fontSize:14, fontWeight:600, textDecoration:'none',
            }}>Accès partenaire</Link>
          </>
        )}
        <div style={{ textAlign:'center', fontSize:10.5, color:'var(--text-faint)', marginTop:18 }}>{COPYRIGHT}</div>
      </div>
    </FondEcran>
  )
}
