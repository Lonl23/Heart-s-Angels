# Démo soirée — Mes souhaits (Camille)

Mini-app **autonome** qui réutilise les écrans réels de l’application Heart’s Angels
(`MesMissions` → `MenuMission` → récap / rapport médical / contacts / terrain)
avec le souhait de formation **Camille**, sans compte ni serveur.

- Progression : `localStorage` sur chaque téléphone (aucune sync).
- Build : `npm install && npm run build` → dossier `public/` (hébergement Cursor / static).
- Affiche QR : `/affiche/`

URL publiée : https://mes-souhaits-soiree.apps.grok.bot

Rebuild (12 déc. 2026) : fixture Camille alignée sur le souhait de formation réel (matériel, protocole, médicaments SN, PEC/équipe, plaque 1-ABC-123).

Rebuild (12 déc. 2026) : schéma carrosserie Ford Transit activé (mock lire_carrosserie → ford_transit_l2h2).

Rebuild (12 déc. 2026) : isolation totale — aucun appel ni écriture vers le backend / base Heart’s Angels (trajets mock, config vide, envois désactivés).
