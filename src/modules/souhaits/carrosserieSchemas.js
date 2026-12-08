/** Schémas carrosserie SVG par plaque (extensible : Sprinter, Vito…). */

export function normaliserPlaque(p) {
  return String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/**
 * Suggestions à la création en flotte (pas la règle terrain).
 * En mission : seul `plaques_vehicules.schema_carrosserie` compte.
 */
export const SCHEMA_PAR_PLAQUE = {
  '2BNZ474': 'ford_transit_l2h2',
  '1ABC123': 'ford_transit_l2h2', // Ambulance démo / formation
}

export const SCHEMAS = {
  ford_transit_l2h2: {
    id: 'ford_transit_l2h2',
    label: 'Ford Transit L2H2',
    plaqueExemple: '2 BNZ 474',
  },
}

export function schemaPourPlaque(plaque, schemaForce) {
  if (schemaForce && SCHEMAS[schemaForce]) return SCHEMAS[schemaForce]
  const id = SCHEMA_PAR_PLAQUE[normaliserPlaque(plaque)]
  return id ? SCHEMAS[id] : null
}

export function aSchemaCarrosserie(plaque, schemaForce) {
  return !!schemaPourPlaque(plaque, schemaForce)
}
