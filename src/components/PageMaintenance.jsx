import { useState } from 'react'
import { Page } from '@/components/ui'
import { supabase } from '@/lib/supabase'
import { FormPinSiteProdOuverture } from '@/components/PinSiteProd'
import { poserDeverrouillageSiteProd } from '@/lib/pinSiteProd'

const MESSAGE_DEFAUT =
  'L’équipe informatique réaménage cet endroit pour le plus grand confort des volontaires. Elle reviendra très vite.'

export default function PageMaintenance({ titre, message, accesPinSiteProd = false, onDeverrouille }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  async function ouvrirPin(pin) {
    setBusy(true)
    setMsg(null)
    const { data, error } = await supabase.rpc('ouvrir_acces_site_prod_pin', { p_pin: pin })
    setBusy(false)
    if (error) {
      setMsg({ ok: false, t: error.message })
      return
    }
    if (!data?.ok) {
      setMsg({ ok: false, t: data?.error || 'Code incorrect.' })
      return
    }
    poserDeverrouillageSiteProd(data.minutes || 240)
    setMsg({ ok: true, t: 'Accès informatique ouvert pour quelques heures.' })
    onDeverrouille?.()
  }

  return (
    <Page title={titre || 'Bientôt de retour'}>
      <div
        style={{
          maxWidth: 520,
          margin: '28px auto',
          padding: '28px 24px',
          textAlign: 'center',
          background: 'var(--card)',
          border: '1px solid var(--border)',
          borderRadius: 16,
        }}
      >
        <div style={{ fontSize: 40, marginBottom: 12 }} aria-hidden>🛠️</div>
        <h2 style={{ margin: '0 0 12px', fontSize: '1.35rem', color: 'var(--heading)', fontWeight: 700 }}>
          Mise à jour en cours
        </h2>
        <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.55, color: 'var(--text)' }}>
          {message || MESSAGE_DEFAUT}
        </p>
        {accesPinSiteProd && (
          <FormPinSiteProdOuverture onOuvrir={ouvrirPin} saving={busy} msg={msg} />
        )}
      </div>
    </Page>
  )
}

export { MESSAGE_DEFAUT as MESSAGE_MAINTENANCE_DEFAUT }
