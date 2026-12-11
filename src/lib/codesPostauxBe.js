/** Lookup code postal belge → localités / sous-localités (zippopotam + cache). */

const cache = new Map()

function nettoyerCp(cp) {
  return String(cp || '').replace(/\D/g, '').slice(0, 4)
}

function normaliserPlace(name) {
  return String(name || '')
    .replace(/\s+/g, ' ')
    .replace(/Jemeppesur-Meuse/i, 'Jemeppe-sur-Meuse')
    .trim()
}

/**
 * Choisit une localité par défaut quand le CP a plusieurs entrées
 * (ex. 4317 → « Faimes » plutôt que « Faimes Celles »).
 */
export function localiteParDefaut(places) {
  if (!Array.isArray(places) || !places.length) return null
  if (places.length === 1) return places[0]
  const sorted = [...places].sort((a, b) => a.localite.length - b.localite.length
    || a.localite.localeCompare(b.localite, 'fr'))
  const court = sorted[0]
  const base = court.localite.toLowerCase()
  const toutesAutour = places.every(p => {
    const n = p.localite.toLowerCase()
    return n === base || n.startsWith(`${base} `) || n.startsWith(`${base}-`)
  })
  return toutesAutour ? court : null
}

/**
 * @returns {Promise<Array<{ localite: string, cp: string, pays: string }>>}
 */
export async function localitesDepuisCp(cp) {
  const code = nettoyerCp(cp)
  if (code.length !== 4) return []
  if (cache.has(code)) return cache.get(code)

  try {
    const r = await fetch(`https://api.zippopotam.us/be/${code}`, {
      headers: { Accept: 'application/json' },
    })
    if (!r.ok) {
      // Ne pas cacher définitivement les 5xx / réseau intermittent
      if (r.status >= 500) return []
      cache.set(code, [])
      return []
    }
    const j = await r.json()
    const seen = new Set()
    const places = []
    for (const p of j.places || []) {
      const localite = normaliserPlace(p['place name'])
      if (!localite || seen.has(localite.toLowerCase())) continue
      seen.add(localite.toLowerCase())
      places.push({
        localite,
        cp: code,
        pays: 'Belgique',
        region: p.state || '',
      })
    }
    cache.set(code, places)
    return places
  } catch {
    // CSP / réseau : ne pas figer un échec dans le cache
    return []
  }
}
