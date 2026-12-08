-- Derniers km connus + schéma carrosserie SVG par plaque

alter table public.plaques_vehicules
  add column if not exists schema_carrosserie text,
  add column if not exists dernier_km numeric,
  add column if not exists carrosserie jsonb not null default '{"marks":[]}'::jsonb;

update public.plaques_vehicules
set schema_carrosserie = 'ford_transit_l2h2'
where upper(replace(replace(plaque, ' ', ''), '-', '')) = '2BNZ474'
  and coalesce(schema_carrosserie, '') = '';

create or replace function public.normaliser_plaque(p text)
returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Dernier kilométrage connu pour une plaque (vrais souhaits uniquement).
create or replace function public.dernier_km_vehicule(p_plaque text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  cle text := public.normaliser_plaque(p_plaque);
  km_reg numeric;
  km_hist numeric;
begin
  if cle is null or cle = '' then
    return json_build_object('ok', true, 'km', null);
  end if;

  select pv.dernier_km into km_reg
  from public.plaques_vehicules pv
  where public.normaliser_plaque(pv.plaque) = cle
  limit 1;

  select max(km) into km_hist
  from (
    select
      case
        when (vx->>'kms_retour') ~ '^[0-9]+([.,][0-9]+)?$'
          then replace(vx->>'kms_retour', ',', '.')::numeric
        when (vx->>'kms_depart') ~ '^[0-9]+([.,][0-9]+)?$'
          then replace(vx->>'kms_depart', ',', '.')::numeric
        else null
      end as km
    from public.souhaits s
    cross join lateral jsonb_array_elements(coalesce(s.mission->'vecteurs', '[]'::jsonb)) vx
    where coalesce(s.fictif, false) is not true
      and coalesce(s.mission->>'demo_cle', '') = ''
      and public.normaliser_plaque(vx->>'plaque') = cle
  ) t
  where km is not null;

  return json_build_object(
    'ok', true,
    'km', coalesce(km_reg, km_hist),
    'plaque_norm', cle
  );
end $$;

grant execute on function public.dernier_km_vehicule(text) to authenticated;

-- Lire / sauver les marques carrosserie persistantes d'une plaque.
create or replace function public.lire_carrosserie_vehicule(p_plaque text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  cle text := public.normaliser_plaque(p_plaque);
  r public.plaques_vehicules%rowtype;
  schema_def text;
begin
  if cle is null or cle = '' then
    return json_build_object('ok', true, 'schema', null, 'marks', '[]'::jsonb, 'dernier_km', null);
  end if;

  select * into r
  from public.plaques_vehicules pv
  where public.normaliser_plaque(pv.plaque) = cle
  limit 1;

  -- Uniquement le schéma encodé en fiche flotte (pas de fallback plaque).
  schema_def := nullif(trim(coalesce(r.schema_carrosserie, '')), '');

  if r.id is null then
    return json_build_object(
      'ok', true,
      'schema', schema_def,
      'marks', '[]'::jsonb,
      'dernier_km', null,
      'plaque', p_plaque
    );
  end if;

  return json_build_object(
    'ok', true,
    'schema', schema_def,
    'marks', coalesce(r.carrosserie->'marks', '[]'::jsonb),
    'dernier_km', r.dernier_km,
    'plaque', r.plaque,
    'libelle', r.libelle
  );
end $$;

grant execute on function public.lire_carrosserie_vehicule(text) to authenticated;

create or replace function public.sauver_carrosserie_vehicule(
  p_plaque text,
  p_marks jsonb,
  p_souhait uuid default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  cle text := public.normaliser_plaque(p_plaque);
  schema_def text;
  id_row uuid;
begin
  if cle is null or cle = '' then
    return json_build_object('ok', false, 'error', 'plaque manquante');
  end if;
  if auth.uid() is null then
    return json_build_object('ok', false, 'error', 'non authentifié');
  end if;

  schema_def := case when cle = '2BNZ474' then 'ford_transit_l2h2' else null end;

  select id into id_row
  from public.plaques_vehicules
  where public.normaliser_plaque(plaque) = cle
  limit 1;

  if id_row is null then
    insert into public.plaques_vehicules (plaque, schema_carrosserie, carrosserie)
    values (
      trim(coalesce(p_plaque, cle)),
      schema_def,
      jsonb_build_object('marks', coalesce(p_marks, '[]'::jsonb), 'updated_at', now(), 'souhait_id', p_souhait)
    )
    returning id into id_row;
  else
    update public.plaques_vehicules
    set
      schema_carrosserie = coalesce(schema_carrosserie, schema_def),
      carrosserie = jsonb_build_object(
        'marks', coalesce(p_marks, '[]'::jsonb),
        'updated_at', now(),
        'souhait_id', p_souhait
      )
    where id = id_row;
  end if;

  return json_build_object('ok', true, 'id', id_row);
end $$;

grant execute on function public.sauver_carrosserie_vehicule(text, jsonb, uuid) to authenticated;

-- Met à jour aussi dernier_km quand on encode kms_retour / kms_depart.
create or replace function public.maj_releves_vehicule(p_souhait uuid, p_patch jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare
  m jsonb; vid text; arr jsonb; i int; e jsonb; k text; garde jsonb := '{}'::jsonb;
  plaque text; km numeric; cle text;
begin
  if public.est_souhait_demo(p_souhait) then
    foreach k in array array['kms_depart','kms_retour','essence_pct'] loop
      if p_patch ? k then
        garde := garde || jsonb_build_object(k, p_patch -> k);
      end if;
    end loop;
    return public.formation_appliquer(p_souhait, 'releves', null, null, null, garde);
  end if;
  if not public.suis_affecte(p_souhait) then
    return json_build_object('ok', false, 'error', 'non affecté');
  end if;
  select coalesce(mission, '{}'::jsonb) into m from public.souhaits where id = p_souhait for update;
  vid := public.vid_session_terrain(p_souhait, m);
  if vid is null then
    return json_build_object('ok', false, 'error', 'pas de vecteur');
  end if;
  arr := coalesce(m->'vecteurs', '[]'::jsonb);
  for i in 0 .. jsonb_array_length(arr) - 1 loop
    e := arr -> i;
    if e->>'id' = vid then
      foreach k in array array['kms_depart','kms_retour','essence_pct'] loop
        if p_patch ? k then
          e := e || jsonb_build_object(k, p_patch -> k);
        end if;
      end loop;
      plaque := e->>'plaque';
      arr := jsonb_set(arr, array[i::text], e, false);
    end if;
  end loop;
  m := jsonb_set(m, array['vecteurs'], arr, true);
  update public.souhaits set mission = m where id = p_souhait;

  -- Mémoire flotte : dernier km connu
  if plaque is not null and plaque <> '' then
    cle := public.normaliser_plaque(plaque);
    km := null;
    if (p_patch->>'kms_retour') ~ '^[0-9]+([.,][0-9]+)?$' then
      km := replace(p_patch->>'kms_retour', ',', '.')::numeric;
    elsif (p_patch->>'kms_depart') ~ '^[0-9]+([.,][0-9]+)?$' then
      km := replace(p_patch->>'kms_depart', ',', '.')::numeric;
    end if;
    if km is not null then
      update public.plaques_vehicules
      set dernier_km = greatest(coalesce(dernier_km, 0), km),
          schema_carrosserie = coalesce(schema_carrosserie,
            case when cle = '2BNZ474' then 'ford_transit_l2h2' else null end)
      where public.normaliser_plaque(plaque) = cle;
      if not found then
        begin
          insert into public.plaques_vehicules (plaque, dernier_km, schema_carrosserie)
          values (
            trim(plaque),
            km,
            case when cle = '2BNZ474' then 'ford_transit_l2h2' else null end
          );
        exception when unique_violation then
          update public.plaques_vehicules
          set dernier_km = greatest(coalesce(dernier_km, 0), km)
          where public.normaliser_plaque(plaque) = cle;
        end;
      end if;
    end if;
  end if;

  return json_build_object('ok', true);
end $$;

grant execute on function public.maj_releves_vehicule(uuid, jsonb) to authenticated;

-- Seed km connu actuel pour 2-BNZ-474
update public.plaques_vehicules
set dernier_km = greatest(coalesce(dernier_km, 0), 134062),
    schema_carrosserie = coalesce(schema_carrosserie, 'ford_transit_l2h2')
where public.normaliser_plaque(plaque) = '2BNZ474';

-- Snapshots mission : carrosserie_depart / carrosserie_retour
create or replace function public.sauver_photo_terrain(
  p_souhait uuid, p_vecteur text, p_slot text, p_meta jsonb, p_action text default 'set'
)
returns json language plpgsql security definer set search_path = public as $$
declare
  m jsonb;
  coins text[] := array['avant','arriere','gauche','droit','avant_gauche','avant_droit','arriere_gauche','arriere_droit'];
  extras text[] := array['pec','retour_pec','retour_base','ticket_carburant','ticket_carburant_matin','photos_supp','carrosserie_depart','carrosserie_retour'];
  arr jsonb;
  i int;
  found boolean := false;
  coin_key text;
begin
  if public.est_souhait_demo(p_souhait) then
    return public.formation_appliquer(p_souhait, 'photo', p_slot, p_action, null, p_meta);
  end if;
  if not public.suis_affecte(p_souhait) then
    return json_build_object('ok', false, 'error', 'non affecté');
  end if;
  if p_vecteur is null or p_vecteur = '' then
    return json_build_object('ok', false, 'error', 'vecteur requis');
  end if;
  if not (p_slot = any(coins) or p_slot = any(extras) or p_slot like 'r\_%' escape '\') then
    return json_build_object('ok', false, 'error', 'slot interdit');
  end if;
  select coalesce(mission, '{}'::jsonb) into m from public.souhaits where id = p_souhait for update;

  if p_slot = any(coins) then
    m := public._jsonb_set_path(m, array['terrain_photos', p_vecteur, 'coins', p_slot], coalesce(p_meta, 'null'::jsonb));
  elsif p_slot in ('ticket_carburant', 'ticket_carburant_matin', 'carrosserie_depart', 'carrosserie_retour') then
    m := public._jsonb_set_path(m, array['terrain_photos', p_vecteur, p_slot], coalesce(p_meta, 'null'::jsonb));
  elsif p_slot like 'r\_%' escape '\' then
    coin_key := substr(p_slot, 3);
    if coin_key = any(coins) then
      m := public._jsonb_set_path(m, array['terrain_photos', p_vecteur, 'coins_retour', coin_key], coalesce(p_meta, 'null'::jsonb));
    else
      return json_build_object('ok', false, 'error', 'slot interdit');
    end if;
  else
    arr := coalesce(m->'terrain_photos'->p_vecteur->p_slot, '[]'::jsonb);
    if jsonb_typeof(arr) <> 'array' then arr := '[]'::jsonb; end if;
    if p_action = 'add' then
      arr := arr || jsonb_build_array(p_meta);
    elsif p_action = 'delete' then
      arr := coalesce((
        select jsonb_agg(x) from jsonb_array_elements(arr) x
        where x->>'id' is distinct from p_meta->>'id'
      ), '[]'::jsonb);
    else
      for i in 0 .. jsonb_array_length(arr) - 1 loop
        if (arr -> i) ->> 'id' = p_meta->>'id' then
          arr := jsonb_set(arr, array[i::text], p_meta, false);
          found := true;
        end if;
      end loop;
      if not found then arr := arr || jsonb_build_array(p_meta); end if;
    end if;
    m := public._jsonb_set_path(m, array['terrain_photos', p_vecteur, p_slot], arr);
  end if;

  update public.souhaits set mission = m where id = p_souhait;
  return json_build_object('ok', true);
end $$;

grant execute on function public.sauver_photo_terrain(uuid, text, text, jsonb, text) to authenticated;

notify pgrst, 'reload schema';

create or replace function public._photo_dans(
  p_photos jsonb, p_slot text, p_meta jsonb, p_action text
)
returns jsonb
language plpgsql
immutable
as $$
declare
  photos jsonb := coalesce(p_photos, '{}'::jsonb);
  coins text[] := array['avant','arriere','gauche','droit','avant_gauche','avant_droit','arriere_gauche','arriere_droit'];
  arr jsonb;
  i int;
  found boolean := false;
  coin_key text;
begin
  if p_slot = any(coins) then
    return public._jsonb_set_path(photos, array['coins', p_slot], coalesce(p_meta, 'null'::jsonb));
  elsif p_slot in ('ticket_carburant', 'ticket_carburant_matin', 'carrosserie_depart', 'carrosserie_retour') then
    return public._jsonb_set_path(photos, array[p_slot], coalesce(p_meta, 'null'::jsonb));
  elsif p_slot like 'r\_%' escape '\' then
    coin_key := substr(p_slot, 3);
    if not (coin_key = any(coins)) then
      return photos;
    end if;
    return public._jsonb_set_path(photos, array['coins_retour', coin_key], coalesce(p_meta, 'null'::jsonb));
  end if;
  arr := coalesce(photos->p_slot, '[]'::jsonb);
  if jsonb_typeof(arr) <> 'array' then arr := '[]'::jsonb; end if;
  if p_action = 'add' then
    arr := arr || jsonb_build_array(p_meta);
  elsif p_action = 'delete' then
    arr := coalesce((
      select jsonb_agg(x) from jsonb_array_elements(arr) x
      where x->>'id' is distinct from p_meta->>'id'
    ), '[]'::jsonb);
  else
    for i in 0 .. jsonb_array_length(arr) - 1 loop
      if (arr -> i) ->> 'id' = p_meta->>'id' then
        arr := jsonb_set(arr, array[i::text], p_meta, false);
        found := true;
      end if;
    end loop;
    if not found then arr := arr || jsonb_build_array(p_meta); end if;
  end if;
  return public._jsonb_set_path(photos, array[p_slot], arr);
end
$$;
