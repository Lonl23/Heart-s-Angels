/** Recherche d’adresse (Photon, Belgique) → champs rue / n° / CP / localité / pays. */

const PHOTON = 'https://photon.komoot.io/api/'

function sansAccent(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

function paysDepuis(p) {
  const c = String(p.country || p.countrycode || '').trim()
  if (!c) return 'Belgique'
  const low = c.toLowerCase()
  if (low === 'be' || low.includes('belg')) return 'Belgique'
  if (low === 'fr' || low.includes('fran')) return 'France'
  if (low === 'lu' || low.includes('luxem')) return 'Luxembourg'
  if (low === 'nl' || low.includes('nether') || low.includes('pays-bas') || low.includes('nederland')) return 'Pays-Bas'
  if (low === 'de' || low.includes('deut') || low.includes('allem')) return 'Allemagne'
  return c
}

function featureVersAdresse(f) {
  const p = f?.properties || {}
  const rue = String(p.street || (p.osm_key === 'highway' ? p.name : '') || '').trim()
  const numero = String(p.housenumber || '').trim()
  const cp = String(p.postcode || '').replace(/\D/g, '').slice(0, 4)
  const localite = String(
    p.city || p.town || p.village || p.municipality || p.district || p.locality || '',
  ).trim()
  const pays = paysDepuis(p)
  const libelle = [
    [rue, numero].filter(Boolean).join(' '),
    [cp, localite].filter(Boolean).join(' '),
    pays !== 'Belgique' ? pays : '',
  ].filter(Boolean).join(', ')
    || String(p.name || p.district || '').trim()
    || 'Résultat'
  return {
    libelle,
    adresse: { rue, numero, cp, localite, pays },
    score: scoreAdresse(p),
  }
}

function scoreAdresse(p) {
  let s = 0
  if (p.housenumber) s += 4
  if (p.street) s += 3
  if (p.postcode) s += 2
  if (p.city || p.town || p.village) s += 2
  if (String(p.countrycode || '').toUpperCase() === 'BE') s += 2
  if (p.osm_key === 'place' && !p.street) s -= 1
  return s
}

/**
 * @param {string} q
 * @returns {Promise<Array<{ libelle: string, adresse: { rue: string, numero: string, cp: string, localite: string, pays: string } }>>}
 */
export async function rechercherAdresses(q, { limit = 8 } = {}) {
  const needle = String(q || '').replace(/\s+/g, ' ').trim()
  if (needle.length < 3) return []
  const url = `${PHOTON}?q=${encodeURIComponent(needle)}&lang=fr&limit=${limit}&lat=50.5&lon=4.47`
  const r = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error('Recherche adresse indisponible')
  const j = await r.json()
  const seen = new Set()
  const out = []
  for (const f of j.features || []) {
    const hit = featureVersAdresse(f)
    const a = hit.adresse
    if (!a.rue && !a.localite && !a.cp) continue
    const cle = sansAccent(`${a.rue}|${a.numero}|${a.cp}|${a.localite}`)
    if (seen.has(cle)) continue
    seen.add(cle)
    out.push(hit)
  }
  out.sort((x, y) => y.score - x.score || x.libelle.localeCompare(y.libelle, 'fr'))
  return out
}
