# Registre des livraisons bêta

**Livraison normale : URL Firebase (pas de téléchargement).**

- Site cible : [https://appbetaapp.heartsangels.be](https://appbetaapp.heartsangels.be)
- Commande : `npm run ship:beta -- --change "…"`
- Canal Firebase : `beta` (projet `heart-s-angels`)

Les zip `appbetaappV1.x.dist.zip` sont **optionnels** (`--zip`) réservés au secours cPanel.
Ne plus télécharger depuis `raw.githubusercontent.com` : Windows Defender signale souvent un faux positif (`Trojan:Script/Ulthar`).

Machine-readable : [`dist-beta/versions.json`](../dist-beta/versions.json)

---

## Versions

| Version | Date (Europe/Brussels) | Livraison | Résumé |
|---------|------------------------|-----------|--------|
| **1.4** | 2026-12-11 15:55 | https://appbetaapp.heartsangels.be | Livraison bêta via URL Firebase uniquement — plus de zip à télécharger (anti Defender) |
| **1.3** | 2026-12-11 15:51 | `appbetaappV1.3.dist.zip` | Repack zip (compression) pour limiter faux positif Windows Defender Ulthar |
| **1.2** | 2026-12-11 15:50 | `appbetaappV1.2.dist.zip` | Lecteur biométrique PC (Windows Hello / empreinte) pour ouvrir sans QR téléphone |
| **1.1** | 2026-12-11 15:09 | `appbetaappV1.1.dist.zip` | Accès dossiers souhaits : libre récolteur / coord. transport (+ adjoints) ; motif obligatoire pour le reste du staff ; formation sans justificatif |
| **1.0** | 2026-12-11 14:54 | `appbetaappV1.0.dist.zip` | Prise en charge : adresse domicile synchronisée avec la fiche bénéficiaire (légale / résidence) |

---

## Détail

### V1.4 — 11 décembre 2026 à 15:55

URL : https://appbetaapp.heartsangels.be  
Branche de build : `cursor/biometrie-pc-lecteur-c1aa`

- Livraison bêta via URL Firebase uniquement — plus de zip à télécharger (anti Defender)
- npm run ship:beta + workflow GitHub Actions deploy-beta
- Registre sans déploiement Firebase (--no-deploy)

### V1.3 — 11 décembre 2026 à 15:51

Zip (optionnel) : `appbetaappV1.3.dist.zip`  
Branche de build : `cursor/biometrie-pc-lecteur-c1aa`

- Repack zip (compression) pour limiter faux positif Windows Defender Ulthar
- LISEZMOI-BETA.txt dans l’archive + consigne autorisation

### V1.2 — 11 décembre 2026 à 15:50

Zip (optionnel) : `appbetaappV1.2.dist.zip`  
Branche de build : `cursor/biometrie-pc-lecteur-c1aa`

- Lecteur biométrique PC (Windows Hello / empreinte) pour ouvrir sans QR téléphone
- Config 2FA : e-mail + bio suffisent ; app authenticator facultative

### V1.1 — 11 décembre 2026 à 15:09

Zip (optionnel) : `appbetaappV1.1.dist.zip`  
Branche de build : `cursor/souhaits-acces-motif-c1aa`

- Accès dossiers souhaits : libre récolteur / coord. transport (+ adjoints) ; motif obligatoire pour le reste du staff ; formation sans justificatif

### V1.0 — 11 décembre 2026 à 14:54

Zip (optionnel) : `appbetaappV1.0.dist.zip`  
Branche de build : `cursor/recherche-adresse-champs-c1aa`

- Prise en charge : adresse domicile synchronisée avec la fiche bénéficiaire (légale / résidence)
- Prise en charge institution : adresse resynchronisée depuis l’annuaire lié
- IT → Modes d’emploi : téléversement PDF ; joints automatiquement aux invitations volontaires / partenaires
- Auto-complétion code postal → localité rétablie (CSP api.zippopotam.us) + choix auto commune si sous-localités
- Recherche d’adresse sur tous les champs d’encodage manuel : sélection → remplissage rue / n° / CP / localité / pays

> Anciens zip raw GitHub : à éviter. Préférer l’URL Firebase / appbetaapp.
