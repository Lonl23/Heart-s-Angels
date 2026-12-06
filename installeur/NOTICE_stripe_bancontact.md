# Paiement Bancontact (vêtements) — à configurer plus tard

Le code est prêt. Sans clés Stripe, le bouton **Payer Bancontact** affiche
« Paiement non configuré ».

## 1. Compte Stripe (ASBL)

1. Créer / ouvrir le compte Stripe de Heart’s Angels.
2. Activer **Bancontact** (Payment methods).
3. Mode test d’abord (`sk_test_…`), puis live (`sk_live_…`).

## 2. Secrets Supabase Edge

```bash
npx supabase secrets set --project-ref vppmvjqbzdeftrhdoert \
  STRIPE_SECRET_KEY=sk_test_… \
  STRIPE_WEBHOOK_SECRET=whsec_… \
  HA_APP_URL=https://app.heartsangels.be
```

## 3. Déployer la fonction

```bash
npx supabase functions deploy paiement-vetement --project-ref vppmvjqbzdeftrhdoert
```

## 4. Webhook Stripe

URL :

`https://vppmvjqbzdeftrhdoert.supabase.co/functions/v1/paiement-vetement`

Événements :

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`

Copier le **Signing secret** (`whsec_…`) dans `STRIPE_WEBHOOK_SECRET`.

## 5. Comportement

- Volontaire / RH : **Payer Bancontact** sur une demande → Stripe Checkout.
- Webhook → commande `payee` + `mode_paiement = bancontact`.
- La RH peut toujours **Marquer payée** à la main (`mode_paiement = manuel`).
