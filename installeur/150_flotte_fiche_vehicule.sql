-- Fiche flotte complète : documents CT / assurance / CI, notes, accès logistique

alter table public.plaques_vehicules
  add column if not exists notes text,
  add column if not exists marque text,
  add column if not exists modele text,
  add column if not exists documents jsonb not null default '{}'::jsonb;

comment on column public.plaques_vehicules.documents is
  'Docs véhicule : controle_technique | assurance | immatriculation → {path,nom,mime,date_validite,uploaded_at}';

-- Logistique peut gérer la flotte (pas seulement IT / peut_gerer_app)
drop policy if exists plaques_vehicules_write on public.plaques_vehicules;
create policy plaques_vehicules_write on public.plaques_vehicules
  for all to authenticated
  using (public.peut_gerer_app() or public.peut_gerer_stock())
  with check (public.peut_gerer_app() or public.peut_gerer_stock());

drop policy if exists plaques_vehicules_insert_staff on public.plaques_vehicules;
create policy plaques_vehicules_insert_staff on public.plaques_vehicules
  for insert to authenticated
  with check (public.is_staff() and (public.peut_gerer_app() or public.peut_gerer_stock()));

-- Bucket documents flotte
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'flotte-docs',
  'flotte-docs',
  false,
  15728640,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists flotte_docs_select on storage.objects;
drop policy if exists flotte_docs_insert on storage.objects;
drop policy if exists flotte_docs_update on storage.objects;
drop policy if exists flotte_docs_delete on storage.objects;

create policy flotte_docs_select on storage.objects
  for select to authenticated
  using (bucket_id = 'flotte-docs' and public.is_staff() and (public.peut_gerer_stock() or public.peut_gerer_app()));

create policy flotte_docs_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'flotte-docs' and public.is_staff() and (public.peut_gerer_stock() or public.peut_gerer_app()));

create policy flotte_docs_update on storage.objects
  for update to authenticated
  using (bucket_id = 'flotte-docs' and public.is_staff() and (public.peut_gerer_stock() or public.peut_gerer_app()))
  with check (bucket_id = 'flotte-docs' and public.is_staff() and (public.peut_gerer_stock() or public.peut_gerer_app()));

create policy flotte_docs_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'flotte-docs' and public.is_staff() and (public.peut_gerer_stock() or public.peut_gerer_app()));

-- Historique km issus des missions (vrais souhaits)
create or replace function public.historique_km_vehicule(p_plaque text, p_limite int default 20)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cle text := public.normaliser_plaque(p_plaque);
  lim int := greatest(1, least(coalesce(p_limite, 20), 100));
  rows json;
begin
  if not public.is_staff() then
    return json_build_object('ok', false, 'error', 'accès refusé');
  end if;
  if cle is null or cle = '' then
    return json_build_object('ok', true, 'lignes', '[]'::json);
  end if;

  select coalesce(json_agg(x order by x.at desc nulls last), '[]'::json) into rows
  from (
    select
      s.id as souhait_id,
      coalesce(
        nullif(trim(concat_ws(' ', s.beneficiaire_prenom, s.beneficiaire_nom)), ''),
        nullif(s.mission->>'titre', ''),
        nullif(s.description, ''),
        'Mission'
      ) as titre,
      s.date_souhaitee,
      vx->>'id' as vecteur_id,
      case
        when (vx->>'kms_retour') ~ '^[0-9]+([.,][0-9]+)?$'
          then replace(vx->>'kms_retour', ',', '.')::numeric
        else null
      end as kms_retour,
      case
        when (vx->>'kms_depart') ~ '^[0-9]+([.,][0-9]+)?$'
          then replace(vx->>'kms_depart', ',', '.')::numeric
        else null
      end as kms_depart,
      coalesce(
        nullif(s.mission->>'termine_at', '')::timestamptz,
        s.updated_at,
        s.created_at
      ) as at
    from public.souhaits s
    cross join lateral jsonb_array_elements(coalesce(s.mission->'vecteurs', '[]'::jsonb)) vx
    where coalesce(s.fictif, false) is not true
      and coalesce(s.mission->>'demo_cle', '') = ''
      and public.normaliser_plaque(vx->>'plaque') = cle
      and (
        (vx->>'kms_retour') ~ '^[0-9]+([.,][0-9]+)?$'
        or (vx->>'kms_depart') ~ '^[0-9]+([.,][0-9]+)?$'
      )
    order by at desc nulls last
    limit lim
  ) x;

  return json_build_object('ok', true, 'lignes', rows, 'plaque_norm', cle);
end $$;

grant execute on function public.historique_km_vehicule(text, int) to authenticated;

notify pgrst, 'reload schema';
