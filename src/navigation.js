// Menus de l'espace interne, posés sur les modules déjà en ligne.
// L'ordre est celui des vignettes d'accueil : RH, souhaits, secours,
// IT, logistique, trésorerie. Un module sans droit n'est pas listé.
// Un département disparaît si le volontaire ne peut ouvrir aucun de ses
// modules, sauf s'il est marqué toujoursVisible : le département secours
// reste proposé, même vide. Ses modules s'ouvrent en onglets, pas sur l'accueil.

export const DEPARTEMENTS = [
  {
    id: 'rh',
    label: 'Gestion RH',
    icon: '👥',
    to: '/app/departement/rh',
    modules: [
      { key: 'ma_fiche', to: '/app/profil', label: 'Ma fiche', icon: '🪪', desc: 'Identité, compétences, et le livret d’activité à récupérer' },
      { key: 'fiches', to: '/app/volontaires', label: 'Fiches volontaires', icon: '🗂️', desc: 'Invitations, membres et fiches' },
      { key: 'candidatures_volontariat', to: '/app/rh/candidatures', label: 'Demandes de volontariat', icon: '🤝', desc: 'Candidatures du site → fiche et accès' },
      { key: 'defraiements', to: '/app/defraiements', label: 'Défraiements', icon: '🧾', desc: 'Note de frais : forfait et km' },
      { key: 'annuaire', to: '/app/annuaire', label: 'Annuaire', icon: '📇', desc: 'Bénéficiaires, contacts rattachés, institutions' },
      { key: 'organigramme', to: '/app/rh/organigramme', label: 'Organigramme', icon: '🌳', desc: 'N+1, téléphone et e-mail des responsables' },
      { key: 'commandes_vetements', to: '/app/rh/commandes-vetements', label: 'Commandes vêtements', icon: '👕', desc: 'Tailles, commandes payantes et remises' },
      { key: 'config_competences', to: '/app/rh/competences', label: 'Configuration compétences', icon: '🪪', desc: 'Catégories et compétences (ATNUP, AMU, Infirmiers, Secouriste) + n° visa/badge' },
      { key: 'evenements', to: '/app/evenements', label: 'Événements internes', icon: '📣', desc: 'Vignettes ASBL : page d’inscription dans l’app' },
      { key: 'ouvertures', to: '/app/ouvertures', label: 'Inscriptions ouvertes', icon: '🔗', desc: 'Liens Facebook / soirées d’info → liste puis accès app' },
      { key: 'actualites', to: '/app/actualites', label: 'Actualités', icon: '📰', desc: 'Les nouvelles de l’ASBL' },
    ],
  },
  {
    id: 'souhaits',
    label: 'Département souhaits',
    icon: '⭐',
    to: '/app/departement/souhaits',
    modules: [
      { key: 'souhaits', to: '/app/souhaits', label: 'Préparation souhait', icon: '📝', desc: 'Encoder et préparer les dossiers' },
      { key: 'missions', to: '/app/missions', label: 'Mes souhaits', icon: '🎁', desc: 'Terrain : checklists, démarrer, terminer' },
      { key: 'disponibilites', to: '/app/disponibilites', label: 'Disponibilités', icon: '📅', desc: 'Agenda : vos jours et les missions' },
    ],
  },
  {
    id: 'secours',
    label: 'Département secours',
    icon: '🩺',
    to: '/app/departement/secours',
    toujoursVisible: true,
    modules: [
      { key: 'activites_secours', to: '/app/secours/activites', label: 'Activités', icon: '🩺', desc: 'Dispositifs : dimensionner, armer, puis le bilan de fin' },
      { key: 'conventions_dps', to: '/app/secours/conventions', label: 'Conventions DPS', icon: '📄', desc: 'Montant, engagements organisateur et ASBL' },
    ],
  },
  {
    id: 'it',
    label: 'IT',
    icon: '⚙️',
    to: '/app/departement/it',
    modules: [
      { key: 'helpdesk', to: '/app/it/helpdesk', label: 'Helpdesk', icon: '🛠️', desc: 'Signaler un bug ou une suggestion' },
      { key: 'personnalisation', to: '/app/it/personnalisation', label: 'Personnalisation', icon: '🖼️', desc: 'Photos de fond de chaque page et de chaque module' },
      { key: 'admin', to: '/app/admin', label: 'Administration', icon: '🔐', desc: 'Partenaires et accès' },
      { key: 'modes_emploi', to: '/app/it/modes-emploi', label: 'Modes d’emploi', icon: '📘', desc: 'Téléverser les PDF joints aux invitations volontaires et partenaires' },
      { key: 'acces_blocages', to: '/app/acces-blocages', label: 'Blocages d’accès', icon: '🚫', desc: 'Bloquer un compte ou un appareil' },
      { key: 'organigramme_edition', to: '/app/it/organigramme', label: 'Organigramme', icon: '🌳', desc: 'Choisir les personnes et leur N+1' },
      { key: 'config_souhaits', to: '/app/it/configuration', label: 'Configuration souhaits', icon: '⚙️', desc: 'Bases, institutions, matériel, plaques, destinations, allergies, pathologies, antécédents, interfaces O₂' },
      { key: 'actualites_edition', to: '/app/it/actualites', label: 'Rédaction des actualités', icon: '📰', desc: 'Écrire, dater, publier' },
      { key: 'statistiques', to: '/app/it/statistiques', label: 'Statistiques', icon: '📊', desc: 'Tous les souhaits, graphiques et export Excel' },
      { key: 'modules_menu', to: '/app/it/onglets', label: 'Onglets & mises à jour', icon: '🚧', desc: 'Activer ou couper un onglet pendant une mise à jour' },
      { key: 'connectes', to: '/app/it/connectes', label: 'Connectés', icon: '🟢', desc: 'Qui est connecté à l’application en temps réel' },
    ],
  },
  {
    id: 'logistique',
    label: 'Département logistique',
    icon: '📦',
    to: '/app/departement/logistique',
    modules: [
      { key: 'stock', to: '/app/stock', label: 'Stock', icon: '📦', desc: 'Matériel, lieux et mouvements' },
      { key: 'flotte', to: '/app/flotte', label: 'Flotte', icon: '🚑', desc: 'Plaques véhicules et lien stock' },
    ],
  },
  {
    id: 'tresorerie',
    label: 'Trésorerie',
    icon: '💶',
    to: '/app/departement/tresorerie',
    modules: [
      { key: 'tresorerie', to: '/app/tresorerie', label: 'Suivi des notes', icon: '💶', desc: 'Notes demandées, autorisées et payées' },
    ],
  },
]

export function moduleAutorise(key, auth) {
  if (!auth?.can?.('staff')) return false
  // Accès total (présidence / informatique / admin ASBL) : tout le menu.
  // « Ma fiche » reste masquée si les fiches volontaires sont déjà ouvertes.
  if (auth.accesTotal?.()) {
    if (key === 'ma_fiche') return !auth.peutGererFiches?.()
    return true
  }
  if (key === 'ma_fiche') return auth.can('staff') && !auth.peutGererFiches()
  if (key === 'fiches' || key === 'candidatures_volontariat' || key === 'config_competences') return auth.peutGererFiches()
  if (key === 'admin' || key === 'modes_emploi' || key === 'organigramme_edition' || key === 'config_souhaits' || key === 'statistiques') return auth.peutGererApp()
  if (key === 'acces_blocages') return auth.peutBloquerAcces?.()
  if (key === 'modules_menu' || key === 'connectes') return auth.peutGererHelpdesk?.()
  if (key === 'personnalisation') return auth.peutPersonnaliser()
  if (key === 'helpdesk' || key === 'activites_secours') return auth.can('staff')
  if (key === 'conventions_dps') {
    if (!auth.can('staff')) return false
    if (auth.profile?.role === 'admin') return true
    const roles = auth.profile?.fiche?.roles_asbl || []
    return roles.some(r => [
      'resp_dps', 'resp_dps_adjoint',
      'resp_informatique', 'resp_informatique_adjoint',
    ].includes(r))
  }
  if (key === 'actualites') return true
  if (key === 'actualites_edition') return auth.peutPublierActualites()
  if (key === 'organigramme') return true
  if (key === 'commandes_vetements') return auth.can('staff')
  if (key === 'tresorerie') return auth.peutGererDefraiements()
  if (key === 'flotte') return auth.canAccess('stock')
  if (key === 'ouvertures') return auth.canAccess('evenements')
  return auth.canAccess(key)
}

/** Clé partagée pour les routes qui réutilisent un même droit d’accès. */
export function cleMaintenance(key) {
  if (key === 'ouvertures') return 'evenements'
  if (key === 'flotte') return 'stock'
  return key
}

/** Volontaires : page d’attente. Informatique : contenu réel (bypass). */
export function doitVoirMaintenance(key, auth) {
  const cle = cleMaintenance(key)
  if (!cle || !auth?.moduleEnMaintenance?.(cle)) return false
  if (auth.peutGererHelpdesk?.()) return false
  return true
}

/**
 * Site officiel (app.heartsangels.be) coupé depuis la bêta.
 * La bêta n’est jamais bloquée. Sur la prod, déverrouillage via PIN informatique.
 */
export function doitVoirMaintenanceSiteProd(auth) {
  return !!auth?.moduleEnMaintenance?.('site_prod')
}

export function cheminDepartement(departement) {
  return departement.to || `/app/departement/${departement.id}`
}

export function filtrerDepartements(departements, autoriser) {
  return departements
    .map(d => ({ ...d, modules: d.modules.filter(m => autoriser(m.key)) }))
    .filter(d => d.toujoursVisible || d.modules.length > 0)
}

export function cheminActif(pathname, to) {
  if (!to) return false
  if (to === '/app') return pathname === '/app'
  return pathname === to || pathname.startsWith(to + '/')
}

export function departementActif(pathname, departements) {
  return departements.find(d =>
    cheminActif(pathname, cheminDepartement(d)) || d.modules.some(m => cheminActif(pathname, m.to))
  ) || null
}

export function titrePage(pathname, departements = DEPARTEMENTS) {
  const routes = [
    ...departements.flatMap(d => [
      [cheminDepartement(d), d.label],
      ...d.modules.map(m => [m.to, m.label]),
    ]),
    ['/app/profil', 'Ma fiche'],
    ['/app', 'Accueil'],
  ].sort((a, b) => b[0].length - a[0].length)
  for (const [to, label] of routes) {
    if (cheminActif(pathname, to)) return label
  }
  return 'Espace interne'
}
