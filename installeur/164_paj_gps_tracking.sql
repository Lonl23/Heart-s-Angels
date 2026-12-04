-- Tracking PAJ GPS : lien boîtier ↔ plaque + helpers Vault.

alter table public.plaques_vehicules
  add column if not exists paj_device_id bigint,
  add column if not exists paj_device_name text,
  add column if not exists paj_last_lat double precision,
  add column if not exists paj_last_lng double precision,
  add column if not exists paj_last_speed integer,
  add column if not exists paj_last_battery integer,
  add column if not exists paj_last_at timestamptz;

create index if not exists plaques_vehicules_paj_device_idx
  on public.plaques_vehicules (paj_device_id)
  where paj_device_id is not null;

create or replace function public.paj_gps_config()
returns jsonb
language plpgsql
security definer
set search_path = vault, public
as $$
declare
  email text;
  pwd text;
begin
  if auth.role() is distinct from 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'forbidden';
  end if;
  select decrypted_secret into email from vault.decrypted_secrets where name = 'ha_paj_email' limit 1;
  select decrypted_secret into pwd from vault.decrypted_secrets where name = 'ha_paj_password' limit 1;
  if email is null or length(btrim(email)) = 0 or pwd is null or length(btrim(pwd)) = 0 then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'email', btrim(email), 'password', btrim(pwd));
end
$$;

revoke all on function public.paj_gps_config() from public, anon, authenticated;
grant execute on function public.paj_gps_config() to service_role;

comment on function public.paj_gps_config() is
  'Identifiants PAJ GPS (service_role). Vault ha_paj_email + ha_paj_password.';

-- Mise à jour cache position depuis l’Edge (service_role uniquement via RPC definer + check).
create or replace function public.paj_maj_positions(p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  n int := 0;
  did bigint;
begin
  if auth.role() is distinct from 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'forbidden';
  end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb))
  loop
    did := nullif(r->>'device_id', '')::bigint;
    if did is null then continue; end if;
    update public.plaques_vehicules set
      paj_last_lat = nullif(r->>'lat', '')::double precision,
      paj_last_lng = nullif(r->>'lng', '')::double precision,
      paj_last_speed = nullif(r->>'speed', '')::integer,
      paj_last_battery = nullif(r->>'battery', '')::integer,
      paj_last_at = coalesce((r->>'at')::timestamptz, now()),
      paj_device_name = coalesce(nullif(btrim(r->>'name'), ''), paj_device_name)
    where paj_device_id = did;
    if found then n := n + 1; end if;
  end loop;
  return n;
end
$$;

revoke all on function public.paj_maj_positions(jsonb) from public, anon, authenticated;
grant execute on function public.paj_maj_positions(jsonb) to service_role;

notify pgrst, 'reload schema';
