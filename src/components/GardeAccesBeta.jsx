import { useAuth } from '@/hooks/useAuth'
import { Page, Btn } from '@/components/ui'
import { estSiteBeta, estHoteLocal, MESSAGE_BETA_REFUS } from '@/lib/siteHote'

/** Sur la bêta : seuls les profils avec acces_beta (ou IT via seed) passent. */
export default function GardeAccesBeta({ children }) {
  const auth = useAuth()

  if (estHoteLocal()) return children
  if (!estSiteBeta()) return children
  if (auth.loading && !auth.profile) return children
  if (!auth.session || !auth.profile) return children

  const ok = auth.profile.acces_beta === true
  if (ok) return children

  return (
    <Page title="Accès bêta">
      <div style={{
        maxWidth: 480, margin: '40px auto', padding: '28px 24px', textAlign: 'center',
        background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16,
      }}>
        <h2 style={{ margin: '0 0 12px', fontSize: '1.3rem', color: 'var(--heading)' }}>
          Accès non autorisé
        </h2>
        <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.55, color: 'var(--text)' }}>
          {MESSAGE_BETA_REFUS}
        </p>
        <Btn onClick={() => auth.signOut?.()}>Se déconnecter</Btn>
        <div style={{ marginTop: 14, fontSize: 13, color: 'var(--text-muted)' }}>
          Site officiel : app.heartsangels.be
        </div>
      </div>
    </Page>
  )
}
