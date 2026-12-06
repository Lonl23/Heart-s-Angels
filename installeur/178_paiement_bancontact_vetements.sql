-- Paiement Bancontact (Stripe Checkout) pour les commandes vêtements.
-- Secrets Edge à poser plus tard : STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET.

alter table public.commandes_vetements
  add column if not exists stripe_session_id text,
  add column if not exists stripe_payment_intent text,
  add column if not exists mode_paiement text
    check (mode_paiement is null or mode_paiement in ('bancontact', 'manuel', 'autre')),
  add column if not exists paye_at timestamptz;

create unique index if not exists commandes_vetements_stripe_session_uidx
  on public.commandes_vetements (stripe_session_id)
  where stripe_session_id is not null;

comment on column public.commandes_vetements.stripe_session_id is
  'Stripe Checkout Session id (cs_…).';
comment on column public.commandes_vetements.mode_paiement is
  'bancontact = Stripe ; manuel = marqué payé par la RH.';

notify pgrst, 'reload schema';
