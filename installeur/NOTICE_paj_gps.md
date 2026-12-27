# PAJ GPS — tracking véhicules

L’onglet **Souhaits → Suivi terrain** affiche la carte live des boîtiers PAJ liés aux plaques : position, trajet du jour, vitesse et batterie. La position est relue toutes les 8 secondes.

## Secrets (Vault, jamais dans le front)

```sql
select vault.create_secret('<EMAIL_COMPTE_PAJ>', 'ha_paj_email', 'PAJ GPS account email');
select vault.create_secret('<MOT_DE_PASSE_PAJ>', 'ha_paj_password', 'PAJ GPS account password');
```

Si les secrets existent déjà :

```sql
select vault.update_secret(id, '<EMAIL>', 'ha_paj_email', 'PAJ GPS account email')
from vault.secrets where name = 'ha_paj_email';

select vault.update_secret(id, '<MOT_DE_PASSE>', 'ha_paj_password', 'PAJ GPS account password')
from vault.secrets where name = 'ha_paj_password';
```

Compte : celui de [finder-portal / PAJ Connect](https://v2.finder-portal.com) (API `connect.paj-gps.de`).

## Liaison plaque ↔ boîtier

Flotte → fiche véhicule → **Tracking PAJ GPS** :
- coller le **lien de partage** PAJ (`viewmode_<id>_<hash>`), ou
- « Charger la liste PAJ » → choisir le boîtier → Enregistrer.

Le lien de partage suffit pour la position live, sans compte Vault.

## Edge Function

`paj-tracking` (JWT requis) — actions `positions` et `devices`.
`positions` renvoie aussi `trace` (points du jour) et `direction`. Le viewcheck du lien de partage reste uniquement côté serveur.
