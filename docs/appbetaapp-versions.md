# Registre des dist bêta (`appbetaapp`)

Chaque livraison bêta est un zip nommé :

`appbetaappV1.{x}.dist.zip`

À télécharger puis uploader sur cPanel → `appbetaapp.heartsangels.be`.

Lien raw GitHub :

`https://raw.githubusercontent.com/Lonl23/Heart-s-Angels/<branche>/appbetaappV1.{x}.dist.zip`

Si Windows Defender signale Ulthar : faux positif → Autoriser / Restaurer.

Machine-readable : [`dist-beta/versions.json`](../dist-beta/versions.json)  
Construction : `npm run pack:beta -- --change "…"`

---

## Versions

| Version | Date (Europe/Brussels) | Fichier | Résumé |
|---------|------------------------|---------|--------|
| **1.7** | 2026-12-11 16:06 | `appbetaappV1.7.dist.zip` | Trésorerie : tuiles Demandées/Vérifiées/Validées totales + en attente + Payées |
| **1.6** | 2026-12-11 16:01 | `appbetaappV1.6.dist.zip` | Retour livraison zip (compressé) pour upload cPanel appbetaapp |
| **1.5** | 2026-12-11 16:00 | `undefined` | Publication directe cPanel appbetaapp (script prêt) — zip abandonné |
| **1.4** | 2026-12-11 15:55 | `undefined` | Livraison bêta via URL Firebase uniquement — plus de zip à télécharger (anti Defender) |
| **1.3** | 2026-12-11 15:51 | `appbetaappV1.3.dist.zip` | Repack zip (compression) pour limiter faux positif Windows Defender Ulthar |
| **1.2** | 2026-12-11 15:50 | `appbetaappV1.2.dist.zip` | Lecteur biométrique PC (Windows Hello / empreinte) pour ouvrir sans QR téléphone |
| **1.1** | 2026-12-11 15:09 | `appbetaappV1.1.dist.zip` | Accès dossiers souhaits : libre récolteur / coord. transport (+ adjoints) ; motif obligatoire pour le reste du staff ; formation sans justificatif |
| **1.0** | 2026-12-11 14:54 | `appbetaappV1.0.dist.zip` | Prise en charge : adresse domicile synchronisée avec la fiche bénéficiaire (légale / résidence) |

---

## Détail

### V1.7 — 11 décembre 2026 à 16:06

Fichier : `appbetaappV1.7.dist.zip`  
Branche de build : `cursor/tresorerie-tuiles-detail-c1aa`

- Trésorerie : tuiles Demandées/Vérifiées/Validées totales + en attente + Payées

### V1.6 — 11 décembre 2026 à 16:01

Fichier : `appbetaappV1.6.dist.zip`  
Branche de build : `cursor/biometrie-pc-lecteur-c1aa`

- Retour livraison zip (compressé) pour upload cPanel appbetaapp
- Biométrie PC + règles accès souhaits incluses

### V1.5 — 11 décembre 2026 à 16:00

Fichier : `undefined`  
Branche de build : `cursor/biometrie-pc-lecteur-c1aa`

- Publication directe cPanel appbetaapp (script prêt) — zip abandonné
- Secrets CPANEL_* à rafraîchir si login invalide
- Registre sans déploiement cPanel (--no-deploy)

### V1.4 — 11 décembre 2026 à 15:55

Fichier : `undefined`  
Branche de build : `cursor/biometrie-pc-lecteur-c1aa`

- Livraison bêta via URL Firebase uniquement — plus de zip à télécharger (anti Defender)
- npm run ship:beta + workflow GitHub Actions deploy-beta
- Registre sans déploiement Firebase (--no-deploy)

### V1.3 — 11 décembre 2026 à 15:51

Fichier : `appbetaappV1.3.dist.zip`  
Branche de build : `cursor/biometrie-pc-lecteur-c1aa`

- Repack zip (compression) pour limiter faux positif Windows Defender Ulthar
- LISEZMOI-BETA.txt dans l’archive + consigne autorisation

### V1.2 — 11 décembre 2026 à 15:50

Fichier : `appbetaappV1.2.dist.zip`  
Branche de build : `cursor/biometrie-pc-lecteur-c1aa`

- Lecteur biométrique PC (Windows Hello / empreinte) pour ouvrir sans QR téléphone
- Config 2FA : e-mail + bio suffisent ; app authenticator facultative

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
