import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const ICON_VEH = L.divIcon({
  className: 'ha-ops-marker ha-ops-marker-veh',
  html: '<span class="ha-ops-pin ha-ops-pin-veh"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
})

const ICON_ADR = L.divIcon({
  className: 'ha-ops-marker ha-ops-marker-adr',
  html: '<span class="ha-ops-pin ha-ops-pin-adr"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

/**
 * Carte ops : position véhicule (GPS) + adresses du trajet (géocodées OSM).
 * Pas de données médicales.
 */
export default function CarteOps({ vehicle, points }) {
  const box = useRef(null)
  const mapRef = useRef(null)
  const layerRef = useRef(null)

  useEffect(() => {
    if (!box.current || mapRef.current) return undefined
    const map = L.map(box.current, { zoomControl: true, attributionControl: true })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)
    map.setView([50.85, 4.35], 8)
    mapRef.current = map
    layerRef.current = L.layerGroup().addTo(map)
    const t = setTimeout(() => map.invalidateSize(), 80)
    return () => {
      clearTimeout(t)
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const bounds = []

    if (vehicle?.lat != null && vehicle?.lng != null) {
      const lat = Number(vehicle.lat)
      const lng = Number(vehicle.lng)
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const m = L.marker([lat, lng], { icon: ICON_VEH })
          .bindPopup([
            '<strong>Véhicule</strong>',
            vehicle.label || '',
            vehicle.speed != null ? `${vehicle.speed} km/h` : '',
          ].filter(Boolean).join('<br/>'))
        layer.addLayer(m)
        bounds.push([lat, lng])
      }
    }

    for (const p of points || []) {
      if (p?.lat == null || p?.lng == null) continue
      const lat = Number(p.lat)
      const lng = Number(p.lng)
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
      const m = L.marker([lat, lng], { icon: ICON_ADR })
        .bindPopup(`<strong>${escapeHtml(p.label || 'Adresse')}</strong><br/>${escapeHtml(p.text || '')}`)
      layer.addLayer(m)
      bounds.push([lat, lng])
    }

    if (bounds.length === 1) map.setView(bounds[0], 14)
    else if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 })
    setTimeout(() => map.invalidateSize(), 60)
  }, [vehicle, points])

  return (
    <div className="ha-ops-carte-wrap">
      <div ref={box} className="ha-ops-carte" role="img" aria-label="Carte du souhait en cours" />
      <style>{`
        .ha-ops-carte-wrap { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--bg-alt); }
        .ha-ops-carte { height: min(42vh, 360px); width: 100%; }
        .ha-ops-marker { background: transparent; border: 0; }
        .ha-ops-pin { display: block; border-radius: 50%; box-shadow: 0 1px 3px rgba(0,0,0,.28); }
        .ha-ops-pin-veh { width: 22px; height: 22px; background: #0E4A5A; border: 3px solid #fff; }
        .ha-ops-pin-adr { width: 18px; height: 18px; background: #C45C26; border: 2px solid #fff; }
      `}</style>
    </div>
  )
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
