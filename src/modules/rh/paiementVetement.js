import { supabase } from '@/lib/supabase'
import config from '@/app.config'
import { origineAutorisee } from '@/lib/environnement'

async function jetonFrais() {
  const { data: refreshed } = await supabase.auth.refreshSession()
  if (refreshed?.session?.access_token) return refreshed.session.access_token
  const { data: sess } = await supabase.auth.getSession()
  return sess?.session?.access_token || ''
}

/**
 * Ouvre Stripe Checkout (Bancontact si activé dans le Dashboard Stripe).
 * À configurer plus tard : secrets Edge STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET.
 */
export async function ouvrirPaiementBancontact(commandeId) {
  const id = String(commandeId || '').trim()
  if (!id) return { ok: false, error: 'Commande manquante.' }

  const token = await jetonFrais()
  if (!token) return { ok: false, error: 'Session expirée. Reconnectez-vous.' }

  const url = `${String(config.supabase.url).replace(/\/$/, '')}/functions/v1/paiement-vetement`
  const origine = typeof window !== 'undefined' ? origineAutorisee(window.location.origin) : ''

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: config.supabase.anonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ commande_id: id, origine }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return {
      ok: false,
      error: data?.error || data?.message || 'Paiement impossible.',
      nonConfigure: res.status === 503,
    }
  }
  if (!data?.url) return { ok: false, error: 'URL de paiement manquante.' }

  window.location.assign(data.url)
  return { ok: true, url: data.url, session_id: data.session_id }
}
