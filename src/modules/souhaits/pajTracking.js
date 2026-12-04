import { supabase } from '@/lib/supabase'
import config from '@/app.config'

async function token() {
  const { data: refreshed } = await supabase.auth.refreshSession()
  return refreshed?.session?.access_token
    || (await supabase.auth.getSession()).data?.session?.access_token
    || null
}

async function callPaj(body) {
  const jwt = await token()
  if (!jwt) throw Object.assign(new Error('Session expirée.'), { code: 'auth' })
  const url = `${String(config.supabase.url).replace(/\/$/, '')}/functions/v1/paj-tracking`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: config.supabase.anonKey,
      Authorization: `Bearer ${jwt}`,
    },
    body: JSON.stringify(body || {}),
  })
  const payload = await res.json().catch(() => ({}))
  if (!res.ok || payload?.ok === false) {
    const err = new Error(payload?.error || 'Tracking PAJ impossible.')
    err.code = payload?.code || 'paj_error'
    throw err
  }
  return payload
}

/** Positions live des boîtiers liés aux plaques (ou toutes les plaques liées). */
export async function pajPositions(plaques) {
  return callPaj({
    action: 'positions',
    plaques: Array.isArray(plaques) ? plaques.filter(Boolean) : undefined,
  })
}

/** Liste des appareils PAJ du compte ASBL (pour liaison flotte). */
export async function pajDevices() {
  return callPaj({ action: 'devices' })
}
