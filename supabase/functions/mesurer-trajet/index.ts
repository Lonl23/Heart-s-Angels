// Mesure km / durée entre adresses (Nominatim + OSRM) — côté serveur car Photon
// est souvent bloqué/lent depuis le navigateur, et Nominatim exige un User-Agent.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const UA = 'HeartsAngels/1.0 (trajets mission; contact@heartsangels.be)'
const GEO_CACHE = new Map<string, { lat: number; lon: number } | null>()

function cleGeo(q: string) {
  return q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
}

/** Variantes : « …, Belgique » échoue parfois chez Nominatim. */
function variantesAdresse(q: string): string[] {
  const raw = String(q || '').replace(/\s+/g, ' ').trim()
  if (!raw) return []
  const sansPays = raw
    .replace(/,?\s*(belgique|belgium|belgië|belgien)\s*$/i, '')
    .replace(/,\s*$/, '')
    .trim()
  const out = [raw]
  if (sansPays && sansPays !== raw) out.push(sansPays)
  // Rue + CP + localité sans numéro
  const sansNum = sansPays.replace(/\b\d+[A-Za-z]?\b/, '').replace(/\s{2,}/g, ' ').replace(/,\s*,/g, ',').trim()
  if (sansNum && sansNum.length >= 8 && !out.includes(sansNum)) out.push(sansNum)
  return out
}

async function nominatimOnce(q: string): Promise<{ lat: number; lon: number } | null> {
  const url =
    `https://nominatim.openstreetmap.org/search?format=json&limit=3&countrycodes=be&q=${encodeURIComponent(q)}`
  const ctrl = new AbortController()
  const to = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': UA },
      signal: ctrl.signal,
    })
    if (!res.ok) return null
    const rows = await res.json().catch(() => [])
    const hit = Array.isArray(rows) ? rows[0] : null
    const lat = Number(hit?.lat)
    const lon = Number(hit?.lon)
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null
  } catch {
    return null
  } finally {
    clearTimeout(to)
  }
}

async function geocode(q: string): Promise<{ lat: number; lon: number } | null> {
  const key = cleGeo(q)
  if (key.length < 4) return null
  if (GEO_CACHE.has(key)) return GEO_CACHE.get(key) || null

  let pt: { lat: number; lon: number } | null = null
  for (const v of variantesAdresse(q)) {
    pt = await nominatimOnce(v)
    if (pt) break
  }
  GEO_CACHE.set(key, pt)
  return pt
}

async function route(points: { lat: number; lon: number }[]) {
  const path = points.map(p => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(';')
  const bases = [
    'https://router.project-osrm.org/route/v1/driving/',
    'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
  ]
  for (const base of bases) {
    const ctrl = new AbortController()
    const to = setTimeout(() => ctrl.abort(), 8000)
    try {
      const res = await fetch(`${base}${path}?overview=false`, { signal: ctrl.signal })
      if (!res.ok) continue
      const data = await res.json()
      const legs = data?.routes?.[0]?.legs
      if (!Array.isArray(legs) || !legs.length) continue
      return legs.map((l: { distance: number; duration: number }) => ({
        metres: l.distance,
        secondes: l.duration,
      }))
    } catch {
      /* suivant */
    } finally {
      clearTimeout(to)
    }
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: false, error: 'POST requis' }, 405)

  const auth = req.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return json({ ok: false, error: 'Non authentifié' }, 401)

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') || '',
    Deno.env.get('SUPABASE_ANON_KEY') || '',
    { global: { headers: { Authorization: auth } } },
  )
  const { data: userData, error: userErr } = await supabase.auth.getUser()
  if (userErr || !userData?.user) return json({ ok: false, error: 'Non authentifié' }, 401)

  let body: { etapes?: string[] } = {}
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'JSON invalide' }, 400)
  }
  const etapes = (Array.isArray(body.etapes) ? body.etapes : [])
    .map(t => String(t || '').trim())
    .filter(Boolean)
  if (etapes.length < 2) return json({ ok: true, legs: [] })

  const pts = await Promise.all(etapes.map(geocode))
  if (pts.every(Boolean)) {
    const legs = await route(pts as { lat: number; lon: number }[])
    if (legs && legs.length === pts.length - 1) {
      return json({ ok: true, legs })
    }
  }

  const out: ({ metres: number; secondes: number } | null)[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    if (!pts[i] || !pts[i + 1]) {
      out.push(null)
      continue
    }
    const legs = await route([pts[i]!, pts[i + 1]!])
    out.push(legs?.[0] || null)
  }
  return json({ ok: true, legs: out })
})
