# Registre des dist bêta (`appbetaapp`)

Chaque livraison bêta est un zip plat nommé :

`appbetaappV1.{x}.dist.zip`

où `{x}` s’incrémente à chaque nouveau dist.
Lien raw GitHub :

`https://raw.githubusercontent.com/Lonl23/Heart-s-Angels/<branche>/appbetaappV1.{x}.dist.zip`

Machine-readable : [`dist-beta/versions.json`](../dist-beta/versions.json)  
Construction : `npm run pack:beta -- --change "…"`

---

## Versions

| Version | Date (Europe/Brussels) | Fichier | Résumé |
|---------|------------------------|---------|--------|
| **1.3** | 2026-12-27 20:31 | `appbetaappV1.3.dist.zip` | Suivi terrain : carte live de l’ambulance (position, trajet du jour, actualisation toutes les 8 secondes) |
| **1.2** | 2026-12-12 15:36 | `appbetaappV1.2.dist.zip` | 2FA : une seule méthode à la création (mail ou appli) |
| **1.1** | 2026-12-11 15:09 | `appbetaappV1.1.dist.zip` | Accès dossiers souhaits : libre récolteur / coord. transport (+ adjoints) ; motif obligatoire pour le reste du staff ; formation sans justificatif |
| **1.0** | 2026-12-11 14:54 | `appbetaappV1.0.dist.zip` | Prise en charge : adresse domicile synchronisée avec la fiche bénéficiaire (légale / résidence) |

---

## Détail

### V1.3 — 27 décembre 2026 à 20:31

Fichier : `appbetaappV1.3.dist.zip`  
Branche de build : `cursor/ambulance-solumob-paj-c1aa`

- Suivi terrain : carte live de l’ambulance (position, trajet du jour, actualisation toutes les 8 secondes)

### V1.2 — 12 décembre 2026 à 15:36

Fichier : `appbetaappV1.2.dist.zip`  
Branche de build : `cursor/2fa-une-methode-c1aa`

- 2FA : une seule méthode à la création (mail ou appli)
- E-mail de connexion et e-mail perso distincts sur la fiche

### V1.1 — 11 décembre 2026 à 15:09

Fichier : `appbetaappV1.1.dist.zip`  
Branche de build : `cursor/souhaits-acces-motif-c1aa`

- Accès dossiers souhaits : libre récolteur / coord. transport (+ adjoints) ; motif obligatoire pour le reste du staff ; formation sans justificatif

### V1.0 — 11 décembre 2026 à 14:54

Fichier : `appbetaappV1.0.dist.zip`  
Branche de build : `cursor/recherche-adresse-champs-c1aa`

- Prise en charge : adresse domicile synchronisée avec la fiche bénéficiaire (légale / résidence)
- Prise en charge institution : adresse resynchronisée depuis l’annuaire lié
- IT → Modes d’emploi : téléversement PDF ; joints automatiquement aux invitations volontaires / partenaires
- Auto-complétion code postal → localité rétablie (CSP api.zippopotam.us) + choix auto commune si sous-localités
- Recherche d’adresse sur tous les champs d’encodage manuel : sélection → remplissage rue / n° / CP / localité / pays

> Les zip antérieurs non versionnés (`appbetaapp-dist.zip`) ne font pas partie de ce registre.
