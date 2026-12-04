import { supabase } from '@/lib/supabase'

const INTERVAL_MS = 45_000

function metaClient() {
  try {
    return String(navigator.userAgent || '').slice(0, 180)
  } catch {
    return ''
  }
}

export async function toucherPresence(chemin) {
  const hote = typeof location !== 'undefined' ? location.hostname : ''
  const { error } = await supabase.rpc('toucher_presence', {
    p_chemin: chemin || (typeof location !== 'undefined' ? location.pathname : ''),
    p_hote: hote,
    p_client: metaClient(),
  })
  return !error
}

/** Heartbeat tant que la session est active et l’onglet visible. */
export function demarrerPresence(getChemin) {
  let stopped = false
  let timer = null

  async function battre() {
    if (stopped) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    const chemin = typeof getChemin === 'function' ? getChemin() : getChemin
    await toucherPresence(chemin)
  }

  function planifier() {
    if (timer) clearInterval(timer)
    timer = window.setInterval(battre, INTERVAL_MS)
  }

  battre()
  planifier()

  function onVis() {
    if (document.visibilityState === 'visible') battre()
  }
  document.addEventListener('visibilitychange', onVis)
  window.addEventListener('focus', onVis)

  return () => {
    stopped = true
    if (timer) clearInterval(timer)
    document.removeEventListener('visibilitychange', onVis)
    window.removeEventListener('focus', onVis)
  }
}

export async function chargerConnectes(secondes = 120) {
  const { data, error } = await supabase.rpc('liste_presence_connectes', {
    p_secondes: secondes,
  })
  if (error) return { ok: false, error: error.message, rows: [] }
  return { ok: true, rows: data || [] }
}

export function libelleHote(hote) {
  const h = String(hote || '').toLowerCase()
  if (!h) return '—'
  if (h.includes('appbetaapp') || h.includes('beta')) return 'Bêta'
  if (h === 'app.heartsangels.be' || h === 'www.app.heartsangels.be') return 'Prod'
  if (h === 'localhost' || h === '127.0.0.1') return 'Local'
  return h
}
