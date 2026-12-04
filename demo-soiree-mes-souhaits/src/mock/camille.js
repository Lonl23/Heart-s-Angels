/** Fixture fidèle au souhait de formation Camille (formation_detresse). */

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
const PDF_DEMO = '/assets/stupefiants-institutions-CGj755ZG.pdf'

export const CAMILLE_ID = 'a1e0d000-0000-4000-8000-camille00001'

export const CAMILLE_MISSION = {
  demo_cle: 'formation_detresse',
  demo_recyclable: true,
  date_demande: JOUR,
  origine: 'Institution · MRS Les Tilleuls (TEST FICTIF)',
  base_nom: 'Solumob Jemeppe-sur-Meuse',
  base_adresse: {
    rue: 'Rue sous les vignes', numero: '8', cp: '4101', localite: 'Seraing', pays: 'Belgique',
  },
  rdv_base: `${JOUR}T09:00:00`,
  depart_base: `${JOUR}T09:30:00`,
  base_docs: [
    { id: 'base-plan', path: PDF_DEMO, nom: 'Plan base départ.pdf', size: 213800 },
    { id: 'base-check', path: PDF_DEMO, nom: 'Checklist départ.pdf', size: 213800 },
  ],
  pec_type: 'Institution',
  pec_inst_source: 'demandeuse',
  pec_institution: 'MRS Les Tilleuls (TEST FICTIF)',
  pec_adresse: {
    rue: 'Rue de l’Hôpital', numero: '12', cp: '4100', localite: 'Seraing', pays: 'Belgique',
  },
  pec_service: 'Unité de revalidation',
  pec_etage: '2',
  pec_aile: 'Aile B',
  pec_chambre: '214 (FICTIF)',
  arrivee_pec: `${JOUR}T10:00:00`,
  depart_pec: `${JOUR}T10:30:00`,
  pec_precisions: 'FICTIF — badge visiteur à l’accueil. Patient en chaise, O₂ lunettes 2 L/min. Briefing détresse avec l’équipage avant de quitter l’institution.',
  pec_docs: [
    { id: 'pec-consignes', path: PDF_DEMO, nom: 'Consignes prise en charge.pdf', size: 213800 },
  ],
  dest_nom: 'Aquarium-Muséum de Liège',
  dest_adresse: {
    rue: 'Quai Van Beneden', numero: '1', cp: '4020', localite: 'Liège', pays: 'Belgique',
  },
  dest_precisions: 'Aquarium-Muséum (accès PMR côté quai). Stationnement dépose minute. Durée sur place ~ 3 h. FICTIF.',
  arrivee_destination: `${JOUR}T11:00:00`,
  dest_docs: [
    { id: 'dest-acces', path: PDF_DEMO, nom: 'Infos accès destination.pdf', size: 213800 },
  ],
  activites_sur_place: [
    {
      id: 'act-aquarium',
      nom: 'Visite de l’Aquarium',
      heure: `${JOUR}T11:15:00`,
      telephone: '+32 4 366 50 21',
      notes: 'Accueil PMR réservé (FICTIF).',
      adresse: { rue: 'Quai Van Beneden', numero: '1', cp: '4020', localite: 'Liège', pays: 'Belgique' },
      documents: [
        { id: 'act-programme', path: PDF_DEMO, nom: 'Programme visite.pdf', size: 213800 },
      ],
    },
  ],
  lieux: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      type: 'parking',
      nom: 'Parking PMR Aquarium (FICTIF)',
      notes: 'Zone de dépose minute conseillée pour la chaise roulante.',
      adresse: { rue: 'Quai Van Beneden', numero: '3', cp: '4020', localite: 'Liège', pays: 'Belgique' },
      documents: [
        { id: 'park-plan', path: PDF_DEMO, nom: 'Plan parking.pdf', size: 213800 },
      ],
    },
  ],
  retour_type: 'Patient attendu à une heure',
  retour_heure: `${JOUR}T16:00:00`,
  retour_precisions: 'Retour à la MRS pour le repas du soir. Transmettre le rapport à l’accueil (simulation).',
  patient_adresse: {
    rue: 'Rue sous les vignes', numero: '8', cp: '4101', localite: 'Seraing', pays: 'Belgique',
  },
  registre_national: '00000000097',
  consentement: true,
  autorisation_photos: 'sans_visage',
  consignes_equipage:
    'FORMATION FICTIF — Ce n’est PAS un vrai patient.\n'
    + 'Parcours complet : checklists, terrain, bouton rouge protocole de détresse (simulation uniquement).\n'
    + 'En cas de vraie urgence autour de vous : 112.',
  allergies: 'Pénicilline (FICTIF) — collier d’allergie.',
  pathologies: 'BPCO GOLD II, insuffisance cardiaque NYHA II, diabète de type 2 (TOUT EST FICTIF).\nOxygénodépendance de repos 2 L/min.',
  antecedents: 'Fracture du col fémoral 2023 (FICTIF).',
  douleurs: 'Genou droit sensible lors des transferts (FICTIF).',
  voie_acces: 'Pas de voie d’accès en place.',
  mobilisations: 'Quelques pas avec aide, puis chaise roulante. Transfert 2 personnes.',
  communication: 'Normale. Un peu d’essoufflement à l’effort.',
  deglutition: 'Normale, petites gorgées.',
  alimentation: 'Texture normale, éviter repas trop copieux avant le retour.',
  continence_urinaire: 'Protections jour.',
  continence_fecale: 'Continent.',
  precisions_continences: 'Prévoir une protection de réserve dans le sac.',
  cible_saturation_o2: '92–94 %',
  debit_o2: '2',
  apport_o2: 'Lunettes',
  cible_ta: '110–150 / 60–90',
  cible_fc: '60–110',
  protocole_detresse: {
    notes: 'PROTOCOLE FICTIF DE FORMATION.',
    lignes: [
      { id: 'demo-det-adr', medicament: 'Adrénaline', dosage: '1 mg', voie: 'IM' },
      { id: 'demo-det-mida', medicament: 'Midazolam', dosage: '5 mg', voie: 'IV' },
      { id: 'demo-det-morph', medicament: 'Morphine', dosage: '2 mg', voie: 'IV' },
      { id: 'demo-det-salbu', medicament: 'Salbutamol', dosage: '5 mg', voie: 'nebulisation' },
    ],
  },
  vecteurs: [{
    id: 'a1e0d000-0000-4000-8000-000000000001',
    nom: '',
    plaque: '2 BNZ 474',
    type_transport: 'Ambulance',
    roles_requis: ['ambulancier', 'infirmier'],
    externes: [
      { prenom: 'Alex', nom: 'Fictif', role: 'accompagnant', tel: '+32 470 00 00 88' },
    ],
  }],
  equipe_pluri: [
    {
      id: 'a1e0d000-0000-4000-8000-000000000011',
      role: 'medecin',
      prenom: 'Léa',
      nom: 'Fictive',
      tel: '+32 499 00 00 01',
      organisme: 'MRS Les Tilleuls (TEST FICTIF)',
      notes: 'Médecin fictif. En vrai urgence → 112.',
    },
    {
      id: 'a1e0d000-0000-4000-8000-000000000012',
      role: 'kine',
      prenom: 'Julie',
      nom: 'Démo',
      tel: '+32 499 00 00 02',
      organisme: 'MRS Les Tilleuls (TEST FICTIF)',
      notes: 'Kiné fictive, transfert conseillé à 2 personnes.',
    },
  ],
  etape_vehicule: 'a_la_base',
  checklists: {},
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
  beneficiaire_tel_fixe: '04 000 00 02',
  beneficiaire_email: 'camille.demo@fiction.local',
  beneficiaire_adresse: {
    rue: 'Rue sous les vignes', numero: '8', cp: '4101', localite: 'Seraing', pays: 'Belgique',
  },
  description: 'Visite à l’Aquarium-Muséum de Liège. Dossier de formation FICTIF (protocole de détresse). Toutes les données sont inventées — à réaliser puis rejouer le lendemain.',
  localisation: 'Aquarium-Muséum de Liège',
  notes_medicales: 'Dossier médical fictif : BPCO, IC NYHA II, diabète 2, O₂ 2 L/min. Protocole de détresse encodé (simulation).',
  besoins_specifiques: 'Chaise roulante, O₂ lunettes, transfert 2 personnes. Formation — aucun vrai soin.',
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
    id: 'med-1',
    souhait_id: CAMILLE_ID,
    medicament: 'Bisoprolol',
    dosage: '2,5 mg',
    voie: 'PO',
    type_admin: 'programme',
    horaires: ['08:00'],
    notes: 'FICTIF — β-bloquant du matin.',
    ordre: 1,
    donne: false,
  },
  {
    id: 'med-2',
    souhait_id: CAMILLE_ID,
    medicament: 'Metformine',
    dosage: '500 mg',
    voie: 'PO',
    type_admin: 'programme',
    horaires: ['08:00', '18:00'],
    notes: 'FICTIF — avec les repas.',
    ordre: 2,
    donne: false,
  },
]
