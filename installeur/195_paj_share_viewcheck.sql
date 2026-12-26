-- Lien de partage PAJ (stand-alone) : suivi sans compte Vault.

alter table public.plaques_vehicules
  add column if not exists paj_share_viewcheck text;

comment on column public.plaques_vehicules.paj_share_viewcheck is
  'Hash viewcheck du lien de partage PAJ (viewmode_<id>_<hash>). Permet la position live sans identifiants compte.';

notify pgrst, 'reload schema';
