// Mesure km / durée entre adresses (Nominatim + Photon + OSRM) côté serveur.
// JWT déjà vérifié par la gateway (verify_jwt) — on n’exige pas un 2ᵉ getUser fragile.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const UA = 'HeartsAngels/1.0 (trajets mission; https://app.heartsangels.be; contact@heartsangels.be)'
const GEO_CACHE = new Map<string, { lat: number; lon: number } | null>()

function cleGeo(q: string) {
  return q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
}

function variantesAdresse(q: string): string[] {
  const raw = String(q || '').replace(/\s+/g, ' ').trim()
  if (!raw) return []
  const sansPays = raw
    .replace(/,?\s*(belgique|belgium|belgië|belgien)\s*$/i, '')
    .replace(/,\s*$/, '')
    .trim()
  const out = [raw]
  if (sansPays && sansPays !== raw) out.push(sansPays)
  const sansNum = sansPays.replace(/\b\d+[A-Za-z]?\b/, '').replace(/\s{2,}/g, ' ').replace(/,\s*,/g, ',').trim()
  if (sansNum && sansNum.length >= 8 && !out.includes(sansNum)) out.push(sansNum)
  return out
}

async function fetchJson(url: string, headers: Record<string, string>, ms = 8000) {
  const ctrl = new AbortController()
  const to = setTimeout(() => ctrl.abort(), ms)
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal })
    if (!res.ok) return null
    return await res.json().catch(() => null)
  } catch {
    return null
  } finally {
    clearTimeout(to)
  }
}

async function nominatimOnce(q: string): Promise<{ lat: number; lon: number } | null> {
  const url =
    `https://nominatim.openstreetmap.org/search?format=json&limit=3&countrycodes=be&q=${encodeURIComponent(q)}`
  const rows = await fetchJson(url, { Accept: 'application/json', 'User-Agent': UA })
  const hit = Array.isArray(rows) ? rows[0] : null
  const lat = Number(hit?.lat)
  const lon = Number(hit?.lon)
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null
}

function scorePhoton(feature: { properties?: Record<string, unknown> }, query: string) {
  const p = feature?.properties || {}
  const q = cleGeo(query)
  let s = 0
  const rue = cleGeo(String(p.street || (p.osm_key === 'highway' ? p.name : '') || ''))
  const nom = cleGeo(String(p.name || ''))
  if (rue && rue.length > 3 && q.includes(rue)) s += 6
  else if (nom && nom.length > 3 && q.includes(nom)) s += 5
  if (p.postcode && q.includes(String(p.postcode))) s += 3
  const ville = cleGeo(String(p.city || p.district || ''))
  if (ville && ville.length > 2 && q.includes(ville)) s += 2
  if (p.countrycode === 'BE') s += 1
  return s
}

async function photonOnce(q: string): Promise<{ lat: number; lon: number } | null> {
  const url =
    `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=fr&lat=50.5&lon=4.7`
  const data = await fetchJson(url, { Accept: 'application/json' }, 6000)
  const features = Array.isArray(data?.features) ? data.features : []
  let best: { geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> } | null = null
  let bestScore = 0
  for (const f of features) {
    const sc = scorePhoton(f, q)
    if (sc > bestScore) { bestScore = sc; best = f }
  }
  if (!best || bestScore < 4) return null
  const [lon, lat] = best.geometry?.coordinates || []
  return typeof lat === 'number' && typeof lon === 'number' ? { lat, lon } : null
}

async function geocode(q: string): Promise<{ lat: number; lon: number } | null> {
  const key = cleGeo(q)
  if (key.length < 4) return null
  if (GEO_CACHE.has(key)) return GEO_CACHE.get(key) || null

  let pt: { lat: number; lon: number } | null = null
  for (const v of variantesAdresse(q)) {
    pt = await nominatimOnce(v)
    if (pt) break
    pt = await photonOnce(v)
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
    const data = await fetchJson(`${base}${path}?overview=false`, { Accept: 'application/json' }, 8000)
    const legs = data?.routes?.[0]?.legs
    if (!Array.isArray(legs) || !legs.length) continue
    return legs.map((l: { distance: number; duration: number }) => ({
      metres: l.distance,
      secondes: l.duration,
    }))
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: false, error: 'POST requis' }, 405)

  // Gateway verify_jwt=true : Bearer déjà validé. On refuse seulement l’absence de jeton.
  const auth = req.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ') || auth.length < 20) {
    return json({ ok: false, error: 'Non authentifié' }, 401)
  }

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
  return json({ ok: true, legs: out, geocoded: pts.map(p => !!p) })
})
