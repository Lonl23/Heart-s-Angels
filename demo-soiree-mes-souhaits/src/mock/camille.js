/** Fixture alignée sur le souhait de formation Camille (formation_detresse) de l’app réelle — données 100 % fictives. */

export const DEMO_USER = {
  id: '00000000-0000-4000-8000-00000000demo',
  email: 'demo.soiree@local',
}

export const DEMO_PROFILE = {
  id: DEMO_USER.id,
  prenom: 'Demo',
  nom: 'Soirée',
  email: DEMO_USER.email,
  role: 'volontaire',
  actif: true,
  fiche: {
    type_benevole: 'medical',
    qualifications: ['ambulancier', 'infirmier'],
    telephone: '+32 470 00 00 99',
  },
}

const JOUR = new Date().toISOString().slice(0, 10)

export const CAMILLE_ID = '821307d8-139c-4c0a-ae73-30cca3b6236f'
export const VECTEUR_ID = '68b16693-ae06-41f3-969e-cda1ab8cb030'

export const CAMILLE_MISSION = {
  "origine": "Institution · MRS Les Tilleuls (TEST FICTIF)",
  "base_nom": "Solumob Jemeppe-sur-Meuse",
  "cible_fc": "60-90 / min",
  "cible_ta": "120/70",
  "debit_o2": "2",
  "demo_cle": "formation_detresse",
  "dest_nom": "Aquarium-Muséum de Liège (TEST FICTIF)",
  "douleurs": "Arthrose genou droit, EVA 3/10.",
  "pec_aile": "Aile B",
  "pec_type": "Institution",
  "rdv_base": `${JOUR}T09:00`,
  "vecteurs": [
    {
      "id": "68b16693-ae06-41f3-969e-cda1ab8cb030",
      "nom": "Ambulance démo",
      "plaque": "1-ABC-123",
      "roles_requis": [
        "ambulancier",
        "infirmier"
      ],
      "type_transport": "Ambulance"
    }
  ],
  "allergies": "Pénicilline (FICTIF) — collier d’allergie.",
  "apport_o2": "Lunettes",
  "pec_etage": "2",
  "recolteur": "Véronique Cloes",
  "rencontre": {
    "consentement": {
      "nom": "",
      "date": "",
      "accepte": false,
      "signature": ""
    }
  },
  "base_autre": false,
  "depart_pec": `${JOUR}T10:30`,
  "recolteurs": [
    {
      "id": "e8cf0d03-8c94-4182-bd6b-c633ed2e4838",
      "nom": "Cloes",
      "prenom": "Véronique"
    }
  ],
  "voie_acces": "Voie veineuse possible au membre superieur gauche (simulation).",
  "antecedents": "Fracture du col femoral 2023 (FICTIF).",
  "arrivee_pec": `${JOUR}T10:00`,
  "deglutition": "Normale",
  "depart_base": `${JOUR}T09:30`,
  "pathologies": "BPCO GOLD II, insuffisance cardiaque NYHA II, diabète de type 2 (TOUT EST FICTIF).\nOxygénodépendance de repos 2 L/min.",
  "pec_adresse": {
    "cp": "4100",
    "rue": "Rue de l Hopital",
    "pays": "Belgique",
    "numero": "12",
    "localite": "Seraing"
  },
  "pec_chambre": "214 (FICTIF)",
  "pec_service": "Unite de revalidation",
  "retour_type": "Patient attendu a une heure",
  "alimentation": "Diabetique, textures normales",
  "base_adresse": {
    "cp": "4101",
    "rue": "Rue sous les vignes",
    "pays": "Belgique",
    "numero": "8",
    "localite": "Seraing"
  },
  "consentement": false,
  "jour_retenu": "2026-10-17",
  "date_demande": "2026-10-15",
  "dest_adresse": {
    "cp": "4020",
    "rue": "Quai Van Beneden",
    "pays": "Belgique",
    "numero": "1",
    "localite": "Liege"
  },
  "equipe_pluri": [
    {
      "id": "a1e0d000-0000-4000-8000-000000000011",
      "nom": "Fictive",
      "tel": "+32 499 00 00 01",
      "role": "medecin",
      "notes": "Medecin fictif. En vrai urgence : 112.",
      "prenom": "Léa",
      "organisme": "MRS Les Tilleuls (TEST FICTIF)",
      "annuaire_id": "e3c49121-7cc5-44b1-bd0f-7a009fa963fa"
    },
    {
      "id": "a1e0d000-0000-4000-8000-000000000012",
      "nom": "Demo",
      "tel": "+32 499 00 00 02",
      "role": "infirmier",
      "prenom": "Marc",
      "organisme": "MRS Les Tilleuls (TEST FICTIF)",
      "annuaire_id": "12470543-2368-495f-8800-893a131fb295"
    }
  ],
  "retour_heure": `${JOUR}T16:00`,
  "communication": "Normale.",
  "lieux_annexes": [],
  "mobilisations": "Quelques pas puis chaise roulante. Transfert 2 personnes.",
  "base_protocole": "",
  "date_rencontre": "2026-10-14T14:00",
  "pec_precisions": "FICTIF — badge visiteur à l’accueil. Patient en chaise, O₂ lunettes 2 L/min. Briefing détresse avec l’équipage avant de quitter l’institution.",
  "demo_recyclable": true,
  "dest_precisions": "Aquarium-Muséum (accès PMR côté quai). Stationnement dépose minute. Durée sur place ~ 3 h. FICTIF.",
  "materiel_requis": [
    {
      "id": "demo-mat-o2-2",
      "qte": 1,
      "kind": "o2",
      "libelle": "O2 B2L",
      "volume_l": 2
    },
    {
      "id": "demo-mat-o2-5",
      "qte": 1,
      "kind": "o2",
      "libelle": "O2 B5L",
      "volume_l": 5
    },
    {
      "id": "demo-mat-o2-10",
      "qte": 1,
      "kind": "o2",
      "libelle": "O2 B10L",
      "volume_l": 10
    },
    {
      "id": "demo-mat-chaise",
      "qte": 1,
      "kind": "libre",
      "libelle": "Chaise roulante"
    },
    {
      "id": "demo-mat-coussin",
      "qte": 1,
      "kind": "libre",
      "libelle": "Coussin anti-escarres"
    },
    {
      "id": "demo-mat-sac-para",
      "qte": 1,
      "kind": "sac",
      "libelle": "Sac paramedic",
      "lieu_id": "8ea64467-8c0b-4e57-8afb-a027ead6abbb"
    },
    {
      "id": "demo-mat-sac-int",
      "qte": 1,
      "kind": "sac",
      "libelle": "Sac intervention",
      "lieu_id": "4e0072b4-39c7-4cf2-95a0-cf14e2dab5c0"
    },
    {
      "id": "cbf957d4-cba4-419e-ac85-6f541076090e",
      "qte": 1,
      "kind": "libre",
      "libelle": "Farde"
    }
  ],
  "ne_pas_reanimer": false,
  "patient_adresse": {
    "cp": "4101",
    "rue": "Rue sous les vignes",
    "pays": "Belgique",
    "numero": "8",
    "localite": "Seraing"
  },
  "pec_annuaire_id": "34717820-6f0b-446a-a7f7-abbde9f56420",
  "pec_inst_source": "demandeuse",
  "pec_institution": "MRS Les Tilleuls (TEST FICTIF)",
  "priorite_elevee": false,
  "checklist_extras": {
    "pec": [
      {
        "id": "demo-cl-detresse",
        "libelle": "Relire le protocole de detresse (simulation)",
        "medical": true
      }
    ],
    "base": [
      {
        "id": "demo-cl-brief",
        "libelle": "Briefing formation — dossier FICTIF",
        "medical": false
      }
    ]
  },
  "dest_annuaire_id": "5f56c5dd-2814-492e-8342-5ca5412bea99",
  "continence_fecale": "Autonome",
  "registre_national": "00000000097",
  "retour_precisions": "Retour MRS pour le repas du soir. Simulation.",
  "consignes_equipage": "FORMATION FICTIF — Ce n’est PAS un vrai patient.\nParcours complet : checklists, terrain, bouton rouge protocole de détresse (simulation uniquement).\nEn cas de vraie urgence autour de vous : 112. Ne jamais administrer les médicaments du protocole hors simulation.\nUne fois la mission clôturée, le dossier revient en Nouveau le lendemain (départ base 9h30) pour qu’un autre équipage s’entraîne.",
  "protocole_detresse": {
    "notes": "PROTOCOLE FICTIF DE FORMATION. Ordre indicatif après appel du médecin d’équipe et du 112 si le scénario le prévoit. Ne jamais injecter en dehors de la simulation.",
    "lignes": [
      {
        "id": "demo-det-adr",
        "voie": "IM",
        "dosage": "1 mg",
        "medicament": "Adrénaline"
      },
      {
        "id": "demo-det-mida",
        "voie": "IV",
        "dosage": "5 mg",
        "medicament": "Midazolam"
      },
      {
        "id": "demo-det-morph",
        "voie": "IV",
        "dosage": "2 mg",
        "medicament": "Morphine"
      },
      {
        "id": "demo-det-salbu",
        "voie": "nebulisation",
        "dosage": "5 mg",
        "medicament": "Salbutamol"
      },
      {
        "id": "demo-det-gluca",
        "voie": "IM",
        "dosage": "1 mg",
        "medicament": "Glucagon"
      },
      {
        "id": "demo-det-amio",
        "voie": "IV",
        "dosage": "300 mg",
        "medicament": "Amiodarone"
      }
    ]
  },
  "vecteur_etape_prec": {
    "0996a0ea-1cd6-4a81-9e21-c324b130e1f6": "depart_base",
    "68b16693-ae06-41f3-969e-cda1ab8cb030": "depart_plein",
    "a1e0d000-0000-4000-8000-000000000001": "depart_base"
  },
  "activites_sur_place": [],
  "arrivee_destination": `${JOUR}T11:15`,
  "autorisation_photos": "sans_visage",
  "cible_saturation_o2": "92-94 %",
  "continence_urinaire": "Autonome",
  "details_acharnement": "",
  "precisions_continences": "",
  "etape_vehicule": "a_la_base",
  "checklists": {}
}

export const CAMILLE_SOUHAIT = {
  id: CAMILLE_ID,
  statut: 'pret',
  fictif: true,
  date_souhaitee: JOUR,
  date_fin: JOUR,
  dates_possibles: [],
  beneficiaire_prenom: 'Camille',
  beneficiaire_nom: 'TEST-Angel',
  beneficiaire_ddn: '1950-03-12',
  beneficiaire_genre: 'femme',
  beneficiaire_tel_gsm: '0470 00 00 01',
  beneficiaire_tel_fixe: null,
  beneficiaire_email: null,
  beneficiaire_adresse: {
    rue: 'Rue sous les vignes', numero: '8', cp: '4101', localite: 'Seraing', pays: 'Belgique',
  },
  description: 'Visite à l’Aquarium-Muséum de Liège. Dossier de formation FICTIF (protocole de détresse). Toutes les données sont inventées — à réaliser puis rejouer le lendemain.',
  localisation: 'Aquarium-Muséum de Liège',
  notes_medicales: 'Dossier médical fictif : BPCO, IC NYHA II, diabète 2, O₂ 2 L/min. Protocole de détresse encodé (simulation).',
  besoins_specifiques: 'Chaise roulante, O2 lunettes, transfert 2 personnes. Formation — aucun vrai soin.',
  mission: CAMILLE_MISSION,
  heure_depart: '09:30',
  heure_retour: '16:30',
}

/** Ligne liste Mes souhaits (mes_affectations). */
export function affectationCamille(session) {
  const statut = session?.statut || 'pret'
  const etape = session?.etape || 'a_la_base'
  return {
    souhait_id: CAMILLE_ID,
    statut,
    fictif: true,
    beneficiaire_prenom: 'Camille',
    beneficiaire_nom: 'TEST-Angel',
    description: CAMILLE_SOUHAIT.description,
    date_souhaitee: JOUR,
    date_fin: JOUR,
    dates_possibles: [],
    lieu: 'Liège',
    vehicule: 'Ambulance',
    role_mission: 'formation',
    statut_base: null,
    etape_vehicule: etape,
    medecin_tel: '+32 499 00 00 01',
    medecin_nom: 'Léa Fictive',
    demo_cle: 'formation_detresse',
    mission: { ...CAMILLE_MISSION, etape_vehicule: etape },
  }
}

export const MEDICS = [
  {
    "id": "56dfbcbe-6c78-4f38-afaa-8b0ec1385bb9",
    "medicament": "Bisoprolol",
    "dosage": "2,5 mg",
    "voie": "PO",
    "type_admin": "programme",
    "horaires": [
      "08:00"
    ],
    "notes": "FICTIF — beta-bloquant du matin.",
    "ordre": 1,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  },
  {
    "id": "055c09f5-9aae-44ff-be15-cae610f4d41a",
    "medicament": "Metformine",
    "dosage": "500 mg",
    "voie": "PO",
    "type_admin": "programme",
    "horaires": [
      "08:00",
      "18:00"
    ],
    "notes": "FICTIF — avec les repas.",
    "ordre": 2,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  },
  {
    "id": "cb3946af-b2c9-4aee-8f6d-dc77751231af",
    "medicament": "Furosémide",
    "dosage": "40 mg",
    "voie": "PO",
    "type_admin": "programme",
    "horaires": [
      "08:00"
    ],
    "notes": "FICTIF — diuretique.",
    "ordre": 3,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  },
  {
    "id": "3485c8fd-94f2-423a-a644-6ab8037eaca4",
    "medicament": "Paracétamol",
    "dosage": "1 g",
    "voie": "PO",
    "type_admin": "si_necessaire",
    "horaires": null,
    "notes": "FICTIF — douleur ou fievre.",
    "ordre": 4,
    "donne": false,
    "a_prevoir": true,
    "posologie_max": "3 g / 24 h",
    souhait_id: CAMILLE_ID
  },
  {
    "id": "54af15a2-08fe-4b81-a4c2-37a9bf1e01da",
    "medicament": "Adrénaline",
    "dosage": "1 mg",
    "voie": "IM",
    "type_admin": "si_necessaire",
    "horaires": null,
    "notes": "Issu du protocole de détresse (SN)",
    "ordre": 10,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  },
  {
    "id": "db39110a-5b1d-458e-839c-5552b3ce872c",
    "medicament": "Midazolam",
    "dosage": "5 mg",
    "voie": "IV",
    "type_admin": "si_necessaire",
    "horaires": null,
    "notes": "Issu du protocole de détresse (SN)",
    "ordre": 11,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  },
  {
    "id": "31da3a1a-8f24-4995-a7f6-4309d5067b29",
    "medicament": "Morphine",
    "dosage": "2 mg",
    "voie": "IV",
    "type_admin": "si_necessaire",
    "horaires": null,
    "notes": "Issu du protocole de détresse (SN)",
    "ordre": 12,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  },
  {
    "id": "e5b3a4a1-2743-42ca-9687-af182a81891a",
    "medicament": "Salbutamol",
    "dosage": "5 mg",
    "voie": "nebulisation",
    "type_admin": "si_necessaire",
    "horaires": null,
    "notes": "Issu du protocole de détresse (SN)",
    "ordre": 13,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  },
  {
    "id": "b4e624d1-1805-4c46-826b-217d10424395",
    "medicament": "Glucagon",
    "dosage": "1 mg",
    "voie": "IM",
    "type_admin": "si_necessaire",
    "horaires": null,
    "notes": "Issu du protocole de détresse (SN)",
    "ordre": 14,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  },
  {
    "id": "fe76a4a2-e0df-43a2-b2bc-21fdd7d3e0ac",
    "medicament": "Amiodarone",
    "dosage": "300 mg",
    "voie": "IV",
    "type_admin": "si_necessaire",
    "horaires": null,
    "notes": "Issu du protocole de détresse (SN)",
    "ordre": 15,
    "donne": false,
    "a_prevoir": true,
    souhait_id: CAMILLE_ID
  }
]
