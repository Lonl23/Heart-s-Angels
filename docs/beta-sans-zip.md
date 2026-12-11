# Bêta sans téléchargement zip

Windows Defender bloque souvent les zip de l’app (`Trojan:Script/Ulthar.*`) :
c’est un **faux positif** sur les bundles JS. Pour ne plus avoir ce souci,
**on ne télécharge plus de zip** : on ouvre une URL.

## Utilisation quotidienne

1. Ouvrir **https://appbetaapp.heartsangels.be** (ou l’URL du canal Firebase affichée après `ship:beta`)
2. Se connecter normalement (empreinte / Windows Hello / e-mail)

## Livrer une nouvelle bêta (agent / dev)

```bash
npm run ship:beta -- --change "Description du changement"
```

Cela construit l’app et publie le canal Firebase `beta` — **aucun fichier à télécharger**.

Zip cPanel uniquement en secours :

```bash
npm run ship:beta -- --change "…" --zip
```

## Secret CI (une fois)

Pour le workflow GitHub Actions `.github/workflows/deploy-beta.yml` :

```bash
npx firebase-tools login:ci
```

Ajouter le token comme secret `FIREBASE_TOKEN` du dépôt.
