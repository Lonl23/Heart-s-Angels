-- DAR : besoin Henderson + traçabilité des encodeurs

alter table public.souhait_dar_cibles
  add column if not exists besoin_n int,
  add column if not exists besoin_libelle text,
  add column if not exists updated_by uuid references public.profiles(id);

comment on column public.souhait_dar_cibles.besoin_n is
  'Numéro du besoin Virginia Henderson (1–14), si choisi via le référentiel.';
comment on column public.souhait_dar_cibles.besoin_libelle is
  'Libellé du besoin Henderson au moment de l’encodage.';
comment on column public.souhait_dar_cibles.updated_by is
  'Dernier encodeur ayant modifié le tableau D/A/R.';

notify pgrst, 'reload schema';
