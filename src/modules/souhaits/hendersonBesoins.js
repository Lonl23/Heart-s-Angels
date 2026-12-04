/**
 * 14 besoins fondamentaux de Virginia Henderson + cibles (diagnostics infirmiers).
 * Source : planches métier Heart's Angels.
 */
export const BESOINS_HENDERSON = [
  {
    n: 1,
    libelle: 'Respirer',
    couleur: '#2F6FED',
    cibles: [
      'Dégagement inefficace des voies respiratoires',
      'Incapacité de maintenir une respiration spontanée',
      'Intolérance au sevrage de la ventilation assistée',
      'Mode de respiration inefficace',
      'Perturbation des échanges gazeux',
      'Risque élevé de suffocation',
    ],
  },
  {
    n: 2,
    libelle: 'Boire et manger',
    couleur: '#2E9B57',
    cibles: [
      'Allaitement maternel inefficace',
      'Déficit du volume liquidien (déshydratation)',
      'Déficit nutritionnel',
      "Incapacité d'avaler",
      "Incapacité de s'alimenter",
      'Risque élevé de fausse route',
      'Excès nutritionnel',
    ],
  },
  {
    n: 3,
    libelle: 'Éliminer',
    couleur: '#C47A2C',
    cibles: [
      "Altération de l'élimination urinaire",
      'Constipation',
      'Diarrhée',
      'Incontinence fécale',
      'Incontinence urinaire',
      "Incontinence urinaire à l'effort",
      "Incontinence urinaire par réduction du temps d'alerte",
      'Rétention urinaire',
    ],
  },
  {
    n: 4,
    libelle: 'Se mouvoir et maintenir une bonne posture',
    couleur: '#7B5EA7',
    cibles: [
      'Altération de la mobilité physique',
      "Diminution de l'irrigation tissulaire",
      'Diminution du débit cardiaque',
      "Intolérance à l'activité",
    ],
  },
  {
    n: 5,
    libelle: 'Dormir et se reposer',
    couleur: '#C8435A',
    cibles: [
      'Fatigue',
      'Perturbation des habitudes de sommeil',
    ],
  },
  {
    n: 6,
    libelle: 'Se vêtir et se dévêtir',
    couleur: '#3D8BDB',
    cibles: [
      'Incapacité totale de se vêtir',
      'Incapacité partielle de se vêtir',
    ],
  },
  {
    n: 7,
    libelle: 'Maintenir la température corporelle',
    couleur: '#5BA86A',
    cibles: [
      'Hyperthermie',
      'Hypothermie',
      'Thermorégulation inefficace',
    ],
  },
  {
    n: 8,
    libelle: 'Être propre et soigner ses téguments',
    couleur: '#D4894A',
    cibles: [
      "Atteinte à l'intégrité de la muqueuse buccale",
      "Atteinte à l'intégrité de la peau",
      "Atteinte à l'intégrité des tissus",
      'Incapacité de se laver',
      "Risque élevé d'atteinte de l'intégrité de la peau",
    ],
  },
  {
    n: 9,
    libelle: 'Éviter les dangers',
    couleur: '#8B6BB5',
    cibles: [
      'Altération des mécanismes de protection',
      'Altération des opérations de la pensée',
      'Anxiété',
      'Chagrin',
      'Confusion',
      'Déni',
      'Difficulté à maintenir sa santé',
      'Douleur aiguë / chronique',
      'Dysréflexie',
      "Perturbation de l'estime de soi",
      'Peur',
      "Risque d'accident",
      "Risque d'infection",
    ],
  },
  {
    n: 10,
    libelle: 'Communiquer',
    couleur: '#C45B6A',
    cibles: [
      'Altération de la communication verbale',
      'Altération de la perception sensorielle',
      'Isolement social',
      'Risque de sentiment de solitude',
    ],
  },
  {
    n: 11,
    libelle: 'Agir selon ses croyances et valeurs',
    couleur: '#4A90C8',
    cibles: [
      'Bien-être ou mal-être spirituel',
      "Sentiment d'impuissance",
    ],
  },
  {
    n: 12,
    libelle: "S'occuper en vue de se réaliser",
    couleur: '#6BA86A',
    cibles: [
      'Manque de loisirs',
    ],
  },
  {
    n: 13,
    libelle: 'Se recréer',
    couleur: '#D4894A',
    cibles: [
      'Manque de loisirs',
    ],
  },
  {
    n: 14,
    libelle: 'Apprendre',
    couleur: '#8B6BB5',
    cibles: [
      'Manque de connaissances',
    ],
  },
]

/** Liste plate pour la recherche. */
export function toutesCiblesHenderson() {
  const out = []
  for (const b of BESOINS_HENDERSON) {
    for (const c of b.cibles) {
      out.push({
        besoin_n: b.n,
        besoin_libelle: b.libelle,
        couleur: b.couleur,
        cible: c,
      })
    }
  }
  return out
}

export function normaliserRecherche(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function filtrerCiblesHenderson(q) {
  const n = normaliserRecherche(q)
  if (!n) return toutesCiblesHenderson()
  return toutesCiblesHenderson().filter(c => {
    const hay = normaliserRecherche(`${c.besoin_n} ${c.besoin_libelle} ${c.cible}`)
    return hay.includes(n)
  })
}
