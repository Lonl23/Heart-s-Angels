// Tracking véhicules PAJ GPS (connect.paj-gps.de) — credentials côté Vault uniquement.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const PAJ_BASE = 'https://connect.paj-gps.de'

type PajAuth = { token: string; refresh_token?: string }

async function pajLogin(email: string, password: string): Promise<PajAuth> {
  const body = new FormData()
  body.set('email', email)
  body.set('password', password)
  const res = await fetch(`${PAJ_BASE}/api/v1/login`, { method: 'POST', body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.success?.token) {
    throw new Error(data?.error || data?.message || `Login PAJ HTTP ${res.status}`)
  }
  return {
    token: String(data.success.token),
    refresh_token: data.success.refresh_token ? String(data.success.refresh_token) : undefined,
  }
}

async function pajGet(path: string, token: string) {
  const res = await fetch(`${PAJ_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || data?.message || `PAJ HTTP ${res.status}`)
  return data
}

async function pajPostJson(path: string, token: string, payload: unknown) {
  const res = await fetch(`${PAJ_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || data?.message || `PAJ HTTP ${res.status}`)
  return data
}

function mapDevice(d: Record<string, unknown>) {
  const id = Number(d.id)
  const lat = d.last_lat_symbol != null ? Number(d.last_lat_symbol) : null
  const lng = d.last_lng_symbol != null ? Number(d.last_lng_symbol) : null
  const speed = d.last_speed != null ? Number(d.last_speed) : null
  const battery = d.last_battery != null ? Number(d.last_battery) : null
  const ts = d.last_dateunix != null ? Number(d.last_dateunix) : null
  return {
    id: Number.isFinite(id) ? id : null,
    name: String(d.name || '').trim() || null,
    imei: d.imei ? String(d.imei) : null,
    lat: Number.isFinite(lat as number) ? lat : null,
    lng: Number.isFinite(lng as number) ? lng : null,
    speed: Number.isFinite(speed as number) ? speed : null,
    battery: Number.isFinite(battery as number) ? battery : null,
    at: ts && Number.isFinite(ts) ? new Date(ts * 1000).toISOString() : null,
  }
}

function mapPoint(p: Record<string, unknown>, name?: string | null) {
  const id = Number(p.iddevice ?? p.id)
  const lat = p.lat != null ? Number(p.lat) : null
  const lng = p.lng != null ? Number(p.lng) : null
  const speed = p.speed != null ? Number(p.speed) : null
  const battery = p.battery_level != null ? Number(p.battery_level) : null
  const ts = p.dateunix != null ? Number(p.dateunix) : null
  return {
    device_id: Number.isFinite(id) ? id : null,
    name: name || null,
    lat: Number.isFinite(lat as number) ? lat : null,
    lng: Number.isFinite(lng as number) ? lng : null,
    speed: Number.isFinite(speed as number) ? speed : null,
    battery: Number.isFinite(battery as number) ? battery : null,
    at: ts && Number.isFinite(ts) ? new Date(ts * 1000).toISOString() : null,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST requis' }, 405)

  const auth = req.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return json({ error: 'Non authentifié' }, 401)

  const urlSb = Deno.env.get('SUPABASE_URL') || ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

  const asUser = createClient(urlSb, anonKey, { global: { headers: { Authorization: auth } } })
  const { data: userData, error: userErr } = await asUser.auth.getUser()
  if (userErr || !userData?.user) return json({ error: 'Session invalide' }, 401)

  // Accès : rôles qui voient les souhaits (même filtre que l’onglet Suivi terrain).
  const { data: prof } = await asUser.from('profiles').select('role,fiche,actif').eq('id', userData.user.id).maybeSingle()
  if (!prof || prof.actif === false) return json({ error: 'Accès refusé' }, 403)
  const { data: voirOk } = await asUser.rpc('peut_voir_souhaits')
  if (voirOk !== true) {
    // repli : staff logistique / stock peut lier les boîtiers en flotte
    const roles = Array.isArray((prof.fiche as { roles_asbl?: unknown } | null)?.roles_asbl)
      ? ((prof.fiche as { roles_asbl: unknown[] }).roles_asbl).map(String)
      : []
    const stockOk = ['president', 'vice_president', 'resp_informatique', 'resp_informatique_adjoint', 'administrateur_asbl', 'admin']
      .includes(String(prof.role)) || roles.some((r) => ['logistique', 'logistique_adjoint', 'resp_stock', 'resp_stock_adjoint'].includes(r))
    if (!stockOk) return json({ error: 'Accès refusé' }, 403)
  }

  let body: { action?: string; device_ids?: number[]; plaques?: string[] } = {}
  try { body = await req.json() } catch { /* empty */ }
  const action = String(body.action || 'positions')

  if (!serviceKey) return json({ error: 'Service role manquant' }, 500)
  const admin = createClient(urlSb, serviceKey)
  const { data: cfg } = await admin.rpc('paj_gps_config')
  if (!cfg?.ok || !cfg.email || !cfg.password) {
    return json({
      error: 'Compte PAJ GPS non configuré (Vault ha_paj_email / ha_paj_password).',
      code: 'no_paj_config',
    }, 503)
  }

  let authPaj: PajAuth
  try {
    authPaj = await pajLogin(String(cfg.email), String(cfg.password))
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Login PAJ impossible', code: 'paj_login' }, 502)
  }

  if (action === 'devices') {
    try {
      const data = await pajGet('/api/v1/device', authPaj.token)
      const list = Array.isArray(data?.success) ? data.success : []
      return json({
        ok: true,
        action,
        devices: list.map((d: Record<string, unknown>) => mapDevice(d)).filter((d: { id: number | null }) => d.id != null),
      })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Liste appareils impossible' }, 502)
    }
  }

  // positions (défaut) : boîtiers liés aux plaques demandées, ou à tous les souhaits suivis.
  const { data: vehicules } = await admin.from('plaques_vehicules')
    .select('id,plaque,libelle,paj_device_id,paj_device_name,paj_last_lat,paj_last_lng,paj_last_speed,paj_last_battery,paj_last_at')
    .not('paj_device_id', 'is', null)

  let cible = vehicules || []
  const plaquesFiltre = Array.isArray(body.plaques)
    ? body.plaques.map((p) => String(p || '').trim().toUpperCase()).filter(Boolean)
    : []
  if (plaquesFiltre.length) {
    cible = cible.filter((v) => plaquesFiltre.includes(String(v.plaque || '').toUpperCase()))
  }

  const deviceIds = [...new Set(
    cible.map((v) => Number(v.paj_device_id)).filter((n) => Number.isFinite(n) && n > 0),
  )]

  if (!deviceIds.length) {
    return json({ ok: true, action: 'positions', trackers: [], hint: 'Aucun boîtier PAJ lié à une plaque.' })
  }

  const nameById = new Map<number, string>()
  for (const v of cible) {
    const id = Number(v.paj_device_id)
    if (Number.isFinite(id)) nameById.set(id, v.paj_device_name || v.libelle || v.plaque || String(id))
  }

  let points: ReturnType<typeof mapPoint>[] = []
  try {
    const data = await pajPostJson('/api/v1/trackerdata/getalllastpositions', authPaj.token, {
      deviceIDs: deviceIds,
      fromLastPoint: false,
    })
    const list = Array.isArray(data?.success) ? data.success : []
    points = list.map((p: Record<string, unknown>) => {
      const id = Number(p.iddevice)
      return mapPoint(p, nameById.get(id) || null)
    }).filter((p) => p.device_id != null)
  } catch {
    // Repli : infos last_* sur /device
    try {
      const data = await pajGet('/api/v1/device', authPaj.token)
      const list = Array.isArray(data?.success) ? data.success : []
      points = list
        .map((d: Record<string, unknown>) => mapDevice(d))
        .filter((d: { id: number | null }) => d.id != null && deviceIds.includes(d.id as number))
        .map((d: { id: number | null; name: string | null; lat: number | null; lng: number | null; speed: number | null; battery: number | null; at: string | null }) => ({
          device_id: d.id,
          name: d.name,
          lat: d.lat,
          lng: d.lng,
          speed: d.speed,
          battery: d.battery,
          at: d.at,
        }))
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Positions PAJ impossibles' }, 502)
    }
  }

  // Cache DB
  try {
    await admin.rpc('paj_maj_positions', {
      p_rows: points.map((p) => ({
        device_id: p.device_id,
        name: p.name,
        lat: p.lat,
        lng: p.lng,
        speed: p.speed,
        battery: p.battery,
        at: p.at,
      })),
    })
  } catch { /* non bloquant */ }

  const byDevice = new Map(points.map((p) => [p.device_id, p]))
  const trackers = cible.map((v) => {
    const id = Number(v.paj_device_id)
    const live = byDevice.get(id)
    const lat = live?.lat ?? v.paj_last_lat
    const lng = live?.lng ?? v.paj_last_lng
    return {
      plaque: v.plaque,
      libelle: v.libelle,
      device_id: id,
      name: live?.name || v.paj_device_name || null,
      lat,
      lng,
      speed: live?.speed ?? v.paj_last_speed,
      battery: live?.battery ?? v.paj_last_battery,
      at: live?.at || v.paj_last_at,
      maps: (lat != null && lng != null)
        ? `https://www.google.com/maps?q=${lat},${lng}`
        : null,
    }
  })

  return json({ ok: true, action: 'positions', trackers })
})
