/** Config démo soirée — aucun projet Supabase / backend Heart’s Angels. */
export default {
  organisation: {
    nom: "Heart's Angels (démo)",
    forme: 'ASBL',
    pays: 'BE',
    langue: 'fr',
    devise: 'EUR',
    tauxKm: 0.4326,
    accent: '#1BB0CE',
    logoUrl: '',
  },
  domaine: '',
  vapidPublicKey: '',
  supabase: {
    url: '',
    anonKey: '',
  },
  bases: [
    {
      nom: 'Solumob Jemeppe-sur-Meuse',
      adresse: { rue: 'Rue sous les vignes', numero: '8', cp: '4101', localite: 'Seraing', pays: 'Belgique' },
    },
  ],
}
