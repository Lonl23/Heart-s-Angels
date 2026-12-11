# Bêta : publication cPanel (plus de zip)

Site : **https://appbetaapp.heartsangels.be**

Windows Defender bloque souvent les zip (`Trojan:Script/Ulthar.*`).  
Pour éviter ça, on **publie directement** le dossier `dist/` sur cPanel EX2.

## Commande

```bash
npm run ship:beta -- --change "Description"
```

Secrets Cloud Agent requis :

| Secret | Rôle |
|--------|------|
| `CPANEL_HOST` | URL du panneau cPanel (HTTPS, port 2083) |
| `CPANEL_USER` | compte cPanel |
| `CPANEL_API_TOKEN` | jeton API (préféré) |
| `CPANEL_PASSWORD` | secours FTP si pas de jeton |
| `CPANEL_BETA_DIR` | optionnel, défaut dossier du sous-domaine bêta |

## Zip secours (manuel)

```bash
npm run ship:beta -- --change "…" --zip --no-deploy
```

Produit un zip **local** (non versionné git). À n’utiliser que si la publication auto est impossible.

## Ne plus faire

- Télécharger `appbetaappV*.dist.zip` depuis `raw.githubusercontent.com`
- Déployer la bêta sur Firebase / `.web.app` (prod/bêta = cPanel uniquement)
