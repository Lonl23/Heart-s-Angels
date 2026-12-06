// Paiement Bancontact des commandes vêtements via Stripe Checkout.
// Secrets (Dashboard Supabase → Edge Functions → Secrets), à configurer plus tard :
//   STRIPE_SECRET_KEY      (sk_test_… puis sk_live_…)
//   STRIPE_WEBHOOK_SECRET  (whsec_… du endpoint webhook)
// Optionnel :
//   HA_APP_URL             (défaut https://app.heartsangels.be)
// Dans Stripe Dashboard : activer Bancontact + webhook vers
//   https://<project>.supabase.co/functions/v1/paiement-vetement
//   events : checkout.session.completed, checkout.session.async_payment_succeeded,
//            checkout.session.async_payment_failed
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, stripe-signature',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const URL_APP = (Deno.env.get('HA_APP_URL') || 'https://app.heartsangels.be').replace(/\/$/, '')

function json(o: unknown, status = 200) {
  return new Response(JSON.stringify(o), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

function stripeKey() {
  return (Deno.env.get('STRIPE_SECRET_KEY') || '').trim()
}

function webhookSecret() {
  return (Deno.env.get('STRIPE_WEBHOOK_SECRET') || '').trim()
}

async function stripeForm(path: string, params: Record<string, string>) {
  const key = stripeKey()
  if (!key) throw new Error('Paiement non configuré (STRIPE_SECRET_KEY manquant).')
  const body = new URLSearchParams(params)
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })
  const data = await res.json()
  if (!res.ok) {
    throw new Error(data?.error?.message || `Stripe ${res.status}`)
  }
  return data
}

function serviceClient() {
  const url = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  return createClient(url, serviceKey)
}

async function clientDepuisJwt(req: Request) {
  const url = Deno.env.get('SUPABASE_URL')!
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!
  const auth = req.headers.get('Authorization') || ''
  return createClient(url, anon, {
    global: { headers: { Authorization: auth } },
  })
}

/** Marque la commande payée (idempotent). */
async function marquerPayeeDepuisStripe(session: {
  id?: string
  payment_intent?: string | { id?: string } | null
  metadata?: Record<string, string> | null
  payment_status?: string
}) {
  const commandeId = session?.metadata?.commande_id
  if (!commandeId) return { ok: false, error: 'metadata.commande_id manquant' }
  if (session.payment_status && session.payment_status !== 'paid') {
    return { ok: false, error: `payment_status=${session.payment_status}` }
  }
  const pi = typeof session.payment_intent === 'string'
    ? session.payment_intent
    : session.payment_intent?.id || null

  const sb = serviceClient()
  const { data: cmd, error } = await sb
    .from('commandes_vetements')
    .select('id, statut')
    .eq('id', commandeId)
    .maybeSingle()
  if (error) return { ok: false, error: error.message }
  if (!cmd) return { ok: false, error: 'Commande introuvable' }
  if (cmd.statut === 'annulee') return { ok: false, error: 'Commande annulée' }
  if (['payee', 'commandee', 'livree'].includes(cmd.statut)) {
    // Déjà avancée : au moins tracer la session.
    await sb.from('commandes_vetements').update({
      stripe_session_id: session.id || null,
      stripe_payment_intent: pi,
      mode_paiement: 'bancontact',
      paye_at: new Date().toISOString(),
    }).eq('id', commandeId)
    return { ok: true, deja: true }
  }

  const today = new Date().toISOString().slice(0, 10)
  const { error: upErr } = await sb.from('commandes_vetements').update({
    statut: 'payee',
    paye_le: today,
    paye_at: new Date().toISOString(),
    mode_paiement: 'bancontact',
    stripe_session_id: session.id || null,
    stripe_payment_intent: pi,
  }).eq('id', commandeId)
  if (upErr) return { ok: false, error: upErr.message }
  return { ok: true }
}

async function creerCheckout(req: Request) {
  const sb = await clientDepuisJwt(req)
  const { data: auth, error: authErr } = await sb.auth.getUser()
  if (authErr || !auth?.user) return json({ error: 'Non authentifié.' }, 401)

  const body = await req.json().catch(() => ({}))
  const commandeId = String(body?.commande_id || '').trim()
  if (!commandeId) return json({ error: 'commande_id requis.' }, 400)

  const origine = String(body?.origine || '').replace(/\/$/, '')
  const baseApp = origine && /^https?:\/\//.test(origine) ? origine : URL_APP

  const { data: cmd, error } = await sb
    .from('commandes_vetements')
    .select('*')
    .eq('id', commandeId)
    .maybeSingle()
  if (error) return json({ error: error.message }, 400)
  if (!cmd) return json({ error: 'Commande introuvable.' }, 404)
  if (cmd.profile_id !== auth.user.id) {
    // RH peut aussi ouvrir le lien de paiement pour le volontaire.
    const { data: moi } = await sb.from('profiles').select('role,fiche').eq('id', auth.user.id).maybeSingle()
    const roles = Array.isArray(moi?.fiche?.roles_asbl) ? moi.fiche.roles_asbl.map(String) : []
    const rh = ['admin', 'president'].includes(String(moi?.role || ''))
      || roles.some((r: string) => [
        'president', 'vice_president', 'administrateur_asbl',
        'resp_informatique', 'resp_informatique_adjoint',
        'coord_benevoles', 'coord_benevoles_adjoint',
      ].includes(r))
    if (!rh) return json({ error: 'Cette commande ne vous appartient pas.' }, 403)
  }
  if (cmd.statut !== 'demande') {
    return json({ error: 'Seule une demande ouverte peut être payée.' }, 400)
  }
  const montant = Number(cmd.montant)
  if (!Number.isFinite(montant) || montant <= 0) {
    return json({ error: 'Montant invalide — vérifiez le prix catalogue.' }, 400)
  }
  const cents = Math.round(montant * 100)
  if (cents < 50) return json({ error: 'Montant minimum Stripe : 0,50 €.' }, 400)

  const { data: profil } = await sb
    .from('profiles')
    .select('email,prenom,nom')
    .eq('id', cmd.profile_id)
    .maybeSingle()

  const libelle = [cmd.libelle || cmd.type, cmd.taille, cmd.quantite > 1 ? `×${cmd.quantite}` : '']
    .filter(Boolean).join(' · ')

  const success = `${baseApp}/app/rh/commandes-vetements?paiement=ok&id=${encodeURIComponent(commandeId)}`
  const cancel = `${baseApp}/app/rh/commandes-vetements?paiement=annule&id=${encodeURIComponent(commandeId)}`

  // Pas de payment_method_types : Bancontact via méthodes dynamiques (Dashboard Stripe).
  const session = await stripeForm('checkout/sessions', {
    mode: 'payment',
    locale: 'fr',
    success_url: success,
    cancel_url: cancel,
    client_reference_id: commandeId,
    'metadata[commande_id]': commandeId,
    'metadata[profile_id]': cmd.profile_id,
    'metadata[integration]': 'ha_vetements_bancontact',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'eur',
    'line_items[0][price_data][unit_amount]': String(cents),
    'line_items[0][price_data][product_data][name]': `Vêtement Heart's Angels — ${libelle || 'commande'}`,
    'line_items[0][price_data][product_data][description]': `Commande ${commandeId.slice(0, 8)}`,
    'payment_intent_data[metadata][commande_id]': commandeId,
    ...(profil?.email ? { customer_email: String(profil.email) } : {}),
  })

  await serviceClient().from('commandes_vetements').update({
    stripe_session_id: session.id,
  }).eq('id', commandeId)

  return json({ ok: true, url: session.url, session_id: session.id })
}

async function handleWebhook(req: Request) {
  const secret = webhookSecret()
  if (!secret) return json({ error: 'STRIPE_WEBHOOK_SECRET manquant.' }, 500)
  const key = stripeKey()
  if (!key) return json({ error: 'STRIPE_SECRET_KEY manquant.' }, 500)

  const sig = req.headers.get('stripe-signature') || ''
  const raw = await req.text()

  // Vérification signature (tolérance 5 min) — implémentation légère sans SDK.
  const ok = await verifierSignatureStripe(raw, sig, secret)
  if (!ok) return json({ error: 'Signature Stripe invalide.' }, 400)

  const event = JSON.parse(raw)
  const type = event?.type as string
  const session = event?.data?.object

  if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
    const result = await marquerPayeeDepuisStripe(session)
    if (!result.ok && result.error?.startsWith('payment_status=')) {
      // Bancontact async : completed peut arriver avant paid — on attend async_payment_succeeded.
      return json({ ok: true, pending: true, detail: result.error })
    }
    if (!result.ok) return json(result, 400)
    return json(result)
  }
  if (type === 'checkout.session.async_payment_failed') {
    return json({ ok: true, ignored: 'async_payment_failed' })
  }
  return json({ ok: true, ignored: type })
}

async function verifierSignatureStripe(payload: string, header: string, secret: string) {
  // stripe-signature: t=timestamp,v1=signature
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const [k, ...rest] = p.trim().split('=')
      return [k, rest.join('=')]
    }),
  )
  const t = parts.t
  const v1 = parts.v1
  if (!t || !v1) return false
  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(t))
  if (!Number.isFinite(Number(t)) || age > 300) return false

  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`))
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
  if (hex.length !== v1.length) return false
  let diff = 0
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ v1.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  try {
    if (req.headers.get('stripe-signature')) {
      return await handleWebhook(req)
    }
    return await creerCheckout(req)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const status = /non configuré|STRIPE_SECRET/i.test(msg) ? 503 : 400
    return json({ error: msg }, status)
  }
})
