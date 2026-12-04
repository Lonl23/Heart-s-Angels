/**
 * Zones carrosserie Ford Transit L2H2 — rectangles relatifs (0–1) par vue.
 * Correspond aux panneaux hachurés / panneaux du dessin fourni.
 */

/** @typedef {{ id: string, label: string, x: number, y: number, w: number, h: number }} ZoneDef */

/** @type {Record<string, { label: string, zones: ZoneDef[] }>} */
export const VUES_FORD_TRANSIT_L2H2 = {
  gauche: {
    label: 'Côté gauche (conducteur)',
    zones: [
      { id: 'g_porte_av', label: 'Porte avant', x: 0.18, y: 0.40, w: 0.14, h: 0.34 },
      { id: 'g_panneau_mid', label: 'Panneau central', x: 0.36, y: 0.40, w: 0.18, h: 0.34 },
      { id: 'g_panneau_ar', label: 'Panneau arrière', x: 0.56, y: 0.40, w: 0.16, h: 0.30 },
      { id: 'g_vitre_av', label: 'Vitre avant', x: 0.18, y: 0.18, w: 0.14, h: 0.20 },
      { id: 'g_vitre_mid', label: 'Vitre centrale', x: 0.36, y: 0.18, w: 0.18, h: 0.20 },
      { id: 'g_vitre_ar', label: 'Vitre arrière', x: 0.56, y: 0.18, w: 0.16, h: 0.20 },
      { id: 'g_roue_av', label: 'Roue avant', x: 0.20, y: 0.72, w: 0.12, h: 0.22 },
      { id: 'g_roue_ar', label: 'Roue arrière', x: 0.62, y: 0.72, w: 0.12, h: 0.22 },
      { id: 'g_retroviseur', label: 'Rétroviseur', x: 0.12, y: 0.28, w: 0.06, h: 0.14 },
      { id: 'g_parechoc_av', label: 'Pare-chocs avant', x: 0.02, y: 0.55, w: 0.10, h: 0.20 },
    ],
  },
  droit: {
    label: 'Côté droit (passager)',
    zones: [
      { id: 'd_porte_av', label: 'Porte avant', x: 0.68, y: 0.40, w: 0.14, h: 0.34 },
      { id: 'd_panneau_mid', label: 'Panneau central / coulissante', x: 0.46, y: 0.40, w: 0.18, h: 0.34 },
      { id: 'd_panneau_ar', label: 'Panneau arrière', x: 0.28, y: 0.40, w: 0.16, h: 0.30 },
      { id: 'd_vitre_av', label: 'Vitre avant', x: 0.68, y: 0.18, w: 0.14, h: 0.20 },
      { id: 'd_vitre_mid', label: 'Vitre centrale', x: 0.46, y: 0.18, w: 0.18, h: 0.20 },
      { id: 'd_vitre_ar', label: 'Vitre arrière', x: 0.28, y: 0.18, w: 0.16, h: 0.20 },
      { id: 'd_roue_av', label: 'Roue avant', x: 0.68, y: 0.72, w: 0.12, h: 0.22 },
      { id: 'd_roue_ar', label: 'Roue arrière', x: 0.26, y: 0.72, w: 0.12, h: 0.22 },
      { id: 'd_retroviseur', label: 'Rétroviseur', x: 0.82, y: 0.28, w: 0.06, h: 0.14 },
      { id: 'd_parechoc_av', label: 'Pare-chocs avant', x: 0.88, y: 0.55, w: 0.10, h: 0.20 },
    ],
  },
  avant: {
    label: 'Avant',
    zones: [
      { id: 'av_capot', label: 'Capot', x: 0.28, y: 0.38, w: 0.44, h: 0.14 },
      { id: 'av_parebrise', label: 'Pare-brise', x: 0.28, y: 0.18, w: 0.44, h: 0.18 },
      { id: 'av_phare_g', label: 'Phare gauche', x: 0.12, y: 0.42, w: 0.16, h: 0.14 },
      { id: 'av_phare_d', label: 'Phare droit', x: 0.72, y: 0.42, w: 0.16, h: 0.14 },
      { id: 'av_calandre', label: 'Calandre / logo', x: 0.36, y: 0.50, w: 0.28, h: 0.10 },
      { id: 'av_parechoc', label: 'Pare-chocs', x: 0.22, y: 0.62, w: 0.56, h: 0.16 },
      { id: 'av_retro_g', label: 'Rétroviseur gauche', x: 0.02, y: 0.28, w: 0.10, h: 0.16 },
      { id: 'av_retro_d', label: 'Rétroviseur droit', x: 0.88, y: 0.28, w: 0.10, h: 0.16 },
    ],
  },
  arriere: {
    label: 'Arrière',
    zones: [
      { id: 'ar_porte_g', label: 'Porte arrière gauche', x: 0.18, y: 0.42, w: 0.30, h: 0.32 },
      { id: 'ar_porte_d', label: 'Porte arrière droite', x: 0.52, y: 0.42, w: 0.30, h: 0.32 },
      { id: 'ar_vitre_g', label: 'Vitre arrière gauche', x: 0.20, y: 0.18, w: 0.26, h: 0.20 },
      { id: 'ar_vitre_d', label: 'Vitre arrière droite', x: 0.54, y: 0.18, w: 0.26, h: 0.20 },
      { id: 'ar_parechoc', label: 'Pare-chocs arrière', x: 0.18, y: 0.76, w: 0.64, h: 0.10 },
      { id: 'ar_plaque', label: 'Support plaque', x: 0.28, y: 0.62, w: 0.18, h: 0.10 },
    ],
  },
}

export const ORDRE_VUES = ['gauche', 'droit', 'avant', 'arriere']

export function zoneParId(zoneId) {
  for (const vue of ORDRE_VUES) {
    const z = VUES_FORD_TRANSIT_L2H2[vue].zones.find(x => x.id === zoneId)
    if (z) return { vue, zone: z, vueLabel: VUES_FORD_TRANSIT_L2H2[vue].label }
  }
  return null
}

export function centreZone(zone) {
  return { x: zone.x + zone.w / 2, y: zone.y + zone.h / 2 }
}
