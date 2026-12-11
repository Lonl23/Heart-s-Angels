-- ════════════════════════════════════════════════════════════════════════════
-- Téléversement des modes d’emploi (bucket public) — IT n’a plus qu’à uploader.
-- Idempotent. Après 191_modes_emploi_invitation.sql.
-- ════════════════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'modes-emploi',
  'modes-emploi',
  true,
  15728640,
  array['application/pdf']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

alter table public.app_modes_emploi
  add column if not exists storage_path text;

comment on column public.app_modes_emploi.storage_path is
  'Chemin dans le bucket modes-emploi. Si null, repli /guides/<fichier>.';

-- Assouplir le check fichier (nom d’origine du PDF uploadé).
alter table public.app_modes_emploi drop constraint if exists app_modes_emploi_fichier_chk;
alter table public.app_modes_emploi
  add constraint app_modes_emploi_fichier_chk
  check (fichier ~* '^[A-Za-z0-9._\- ()]+\.pdf$');

drop policy if exists modes_emploi_select on storage.objects;
create policy modes_emploi_select on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'modes-emploi');

drop policy if exists modes_emploi_insert on storage.objects;
create policy modes_emploi_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'modes-emploi' and public.peut_gerer_app());

drop policy if exists modes_emploi_update on storage.objects;
create policy modes_emploi_update on storage.objects
  for update to authenticated
  using (bucket_id = 'modes-emploi' and public.peut_gerer_app());

drop policy if exists modes_emploi_delete on storage.objects;
create policy modes_emploi_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'modes-emploi' and public.peut_gerer_app());
