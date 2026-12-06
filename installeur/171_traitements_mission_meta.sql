-- ════════════════════════════════════════════════════════════════════════════
--  Traitements mission : métadonnées (avis médecin, protocole détresse → SN,
--  lien stup). Les prises (heure, stock patient/ambulance) restent en JSONB.
--  Idempotent. Après 170_notes_frais_n2_president.sql.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.souhait_medicaments
  add column if not exists meta jsonb not null default '{}'::jsonb;

comment on column public.souhait_medicaments.meta is
  'Avis médecin (canal, source, nom), depuis_protocole_detresse, protocole_ligne_id, etc.';

notify pgrst, 'reload schema';
