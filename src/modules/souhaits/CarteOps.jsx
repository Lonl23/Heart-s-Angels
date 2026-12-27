import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const ICON_ADR = L.divIcon({
  className: 'ha-ops-marker ha-ops-marker-adr',
  html: '<span class="ha-ops-pin ha-ops-pin-adr"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

const TRACE_COLORS = ['#0788FF', '#0E4A5A', '#C45C26', '#2E7D4F']

function finite(n) {
  const v = Number(n)
  return Number.isFinite(v) ? v : null
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function vehIcon(direction, moving) {
  const rot = finite(direction)
  const arrow = rot == null
    ? ''
    : `<span class="ha-ops-arrow" style="transform:rotate(${rot}deg)"></span>`
  return L.divIcon({
    className: 'ha-ops-marker ha-ops-marker-veh',
    html: `<span class="ha-ops-pin ha-ops-pin-veh${moving ? ' is-moving' : ' is-stop'}">${arrow}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

function lineFrom(vehicle) {
  const pts = []
  for (const p of vehicle?.trace || []) {
    const lat = finite(p?.lat)
    const lng = finite(p?.lng)
    if (lat == null || lng == null) continue
    const prev = pts[pts.length - 1]
    if (prev && prev[0] === lat && prev[1] === lng) continue
    pts.push([lat, lng])
  }
  const lat = finite(vehicle?.lat)
  const lng = finite(vehicle?.lng)
  if (lat != null && lng != null) {
    const prev = pts[pts.length - 1]
    if (!prev || prev[0] !== lat || prev[1] !== lng) pts.push([lat, lng])
  }
  return pts
}

function popupVehicule(vehicle) {
  const bits = [
    `<strong>${escapeHtml(vehicle.label || 'Véhicule')}</strong>`,
    vehicle.speed != null && vehicle.speed !== '' ? `${escapeHtml(vehicle.speed)} km/h` : '',
    vehicle.battery != null && vehicle.battery !== '' ? `Batterie ${escapeHtml(vehicle.battery)} %` : '',
    vehicle.at ? escapeHtml(new Date(vehicle.at).toLocaleString('fr-BE')) : '',
  ].filter(Boolean)
  return bits.join('<br/>')
}

/**
 * Carte ops : position véhicule (GPS) + trajet du jour + adresses du trajet.
 * Pas de données médicales.
 */
export default function CarteOps({
  vehicle,
  vehicles,
  points,
  tall = false,
  follow = false,
  ariaLabel = 'Carte du souhait en cours',
}) {
  const box = useRef(null)
  const mapRef = useRef(null)
  const layerRef = useRef(null)
  const fittedRef = useRef('')
  const pausedRef = useRef(false)

  const fleet = Array.isArray(vehicles) && vehicles.length
    ? vehicles
    : (vehicle ? [vehicle] : [])

  useEffect(() => {
    if (!box.current || mapRef.current) return undefined
    const map = L.map(box.current, { zoomControl: true, attributionControl: true })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)
    map.setView([50.85, 4.35], 8)
    map.on('dragstart', () => { pausedRef.current = true })
    mapRef.current = map
    layerRef.current = L.layerGroup().addTo(map)
    const t = setTimeout(() => map.invalidateSize(), 80)
    return () => {
      clearTimeout(t)
      map.remove()
      mapRef.current = null
      layerRef.current = null
      fittedRef.current = ''
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const bounds = []

    fleet.forEach((v, i) => {
      const line = lineFrom(v)
      if (line.length > 1) {
        layer.addLayer(L.polyline(line, {
          color: TRACE_COLORS[i % TRACE_COLORS.length],
          weight: 4,
          opacity: 0.85,
        }))
        for (const pt of line) bounds.push(pt)
      }
      const lat = finite(v?.lat)
      const lng = finite(v?.lng)
      if (lat == null || lng == null) return
      const moving = Number(v.speed) > 0
      const m = L.marker([lat, lng], { icon: vehIcon(v.direction, moving), zIndexOffset: 400 })
        .bindPopup(popupVehicule(v))
      layer.addLayer(m)
      bounds.push([lat, lng])
    })

    for (const p of points || []) {
      const lat = finite(p?.lat)
      const lng = finite(p?.lng)
      if (lat == null || lng == null) continue
      const m = L.marker([lat, lng], { icon: ICON_ADR })
        .bindPopup(`<strong>${escapeHtml(p.label || 'Adresse')}</strong><br/>${escapeHtml(p.text || '')}`)
      layer.addLayer(m)
      bounds.push([lat, lng])
    }

    const fitKey = [
      fleet.map(v => v.id || v.plaque || v.label || '').join('|'),
      (points || []).map(p => p.key || p.label || '').join('|'),
      bounds.length ? '1' : '0',
    ].join('::')

    if (bounds.length && fittedRef.current !== fitKey) {
      if (bounds.length === 1) map.setView(bounds[0], 15)
      else map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 })
      fittedRef.current = fitKey
    } else if (follow && !pausedRef.current && fleet.length) {
      const lat = finite(fleet[0]?.lat)
      const lng = finite(fleet[0]?.lng)
      if (lat != null && lng != null && !map.getBounds().pad(-0.18).contains([lat, lng])) {
        map.panTo([lat, lng], { animate: true })
      }
    }
    setTimeout(() => map.invalidateSize(), 60)
  }, [fleet, points, follow])

  function recentrer() {
    const map = mapRef.current
    if (!map) return
    pausedRef.current = false
    const bounds = []
    for (const v of fleet) {
      for (const pt of lineFrom(v)) bounds.push(pt)
    }
    for (const p of points || []) {
      const lat = finite(p?.lat)
      const lng = finite(p?.lng)
      if (lat != null && lng != null) bounds.push([lat, lng])
    }
    if (bounds.length === 1) map.setView(bounds[0], 15)
    else if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 })
  }

  return (
    <div className={`ha-ops-carte-wrap${tall ? ' is-tall' : ''}`}>
      <div ref={box} className="ha-ops-carte" role="img" aria-label={ariaLabel} />
      {fleet.some(v => finite(v?.lat) != null && finite(v?.lng) != null) && (
        <button type="button" className="ha-ops-recenter" onClick={recentrer}>Recentrer</button>
      )}
      <style>{`
        .ha-ops-carte-wrap { position: relative; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--bg-alt); }
        .ha-ops-carte { height: min(42vh, 360px); width: 100%; }
        .ha-ops-carte-wrap.is-tall .ha-ops-carte { height: min(58vh, 520px); }
        .ha-ops-marker { background: transparent; border: 0; }
        .ha-ops-pin { display: block; border-radius: 50%; box-shadow: 0 1px 3px rgba(0,0,0,.28); }
        .ha-ops-pin-veh { position: relative; width: 22px; height: 22px; margin: 2px; background: #0E4A5A; border: 3px solid #fff; }
        .ha-ops-pin-veh.is-moving { background: #0788FF; }
        .ha-ops-pin-veh.is-stop { background: #E08A1E; }
        .ha-ops-pin-adr { width: 18px; height: 18px; background: #C45C26; border: 2px solid #fff; }
        .ha-ops-arrow { position: absolute; left: 50%; top: -7px; width: 0; height: 0; margin-left: -5px; border-left: 5px solid transparent; border-right: 5px solid transparent; border-bottom: 8px solid #fff; transform-origin: 50% 18px; }
        .ha-ops-recenter { position: absolute; z-index: 500; right: 10px; bottom: 22px; border: 0; border-radius: 8px; padding: 6px 10px; font-size: 12.5px; font-weight: 650; background: #fff; color: #0E4A5A; box-shadow: 0 1px 4px rgba(0,0,0,.2); cursor: pointer; }
      `}</style>
    </div>
  )
}
