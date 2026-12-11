# Livraison bêta (zip)

Site cible après upload cPanel : **https://appbetaapp.heartsangels.be**

## Commande

```bash
npm run pack:beta -- --change "Description du changement"
```

Produit `appbetaappV1.{x}.dist.zip` (compressé + `LISEZMOI-BETA.txt`), met à jour le registre, et versionne le zip sur la branche.

Lien raw :

`https://raw.githubusercontent.com/Lonl23/Heart-s-Angels/<branche>/appbetaappV1.{x}.dist.zip`

## Windows Defender

Si Defender signale `Trojan:Script/Ulthar.*` : **faux positif** sur les bundles JS.  
→ **Intervenir** → **Autoriser** / **Restaurer**, puis dézipper et uploader sur cPanel.

## Option : publication auto cPanel

Si les secrets `CPANEL_*` sont valides :

```bash
npm run build && npm run deploy:cpanel:beta
```
