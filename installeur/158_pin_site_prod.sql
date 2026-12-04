-- PIN informatique (7 chiffres) pour déverrouiller app.heartsangels.be en maintenance.

alter table public.profiles
  add column if not exists site_prod_pin_hash text,
  add column if not exists site_prod_pin_at timestamptz,
  add column if not exists site_prod_pin_echecs int not null default 0,
  add column if not exists site_prod_pin_bloque_jusqua timestamptz;

comment on column public.profiles.site_prod_pin_hash is
  'Hash bcrypt du PIN 7 chiffres pour accès informatique pendant la maintenance du site officiel.';

revoke select (site_prod_pin_hash) on public.profiles from authenticated;
revoke update (site_prod_pin_hash, site_prod_pin_echecs, site_prod_pin_bloque_jusqua, site_prod_pin_at)
  on public.profiles from authenticated;

create or replace function public.pin_site_prod_invalide(p_pin text)
returns text
language plpgsql
immutable
as $$
declare
  p text;
  i int;
  d int;
  monoton int;
begin
  p := regexp_replace(coalesce(p_pin, ''), '\D', '', 'g');
  if length(p) <> 7 then
    return 'Le code doit contenir exactement 7 chiffres.';
  end if;
  for i in 2..7 loop
    if substr(p, i, 1) = substr(p, i - 1, 1) then
      return 'Deux chiffres identiques ne peuvent pas se suivre.';
    end if;
  end loop;
  if p = reverse(p) then
    return 'Le code ne peut pas être un nombre miroir.';
  end if;
  monoton := (substr(p, 2, 1)::int - substr(p, 1, 1)::int);
  if abs(monoton) = 1 then
    d := monoton;
    for i in 3..7 loop
      if (substr(p, i, 1)::int - substr(p, i - 1, 1)::int) is distinct from d then
        d := 99;
        exit;
      end if;
    end loop;
    if abs(d) = 1 then
      return 'Le code ne peut pas être une suite de chiffres.';
    end if;
  end if;
  return null;
end
$$;

create or replace function public.peut_definir_pin_site_prod()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select p.role::text = 'admin'
        or coalesce(p.fiche->'roles_asbl' ?| array['resp_informatique','resp_informatique_adjoint'], false)
    from public.profiles p
    where p.id = auth.uid() and coalesce(p.actif, true)
  ), false)
$$;

create or replace function public.definir_pin_site_prod(p_pin text, p_ancien text default null)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  err text;
  h text;
  a text;
begin
  if auth.uid() is null then
    return json_build_object('ok', false, 'error', 'Non authentifié.');
  end if;
  if not public.peut_definir_pin_site_prod() then
    return json_build_object('ok', false, 'error', 'Réservé à l’informatique.');
  end if;
  err := public.pin_site_prod_invalide(p_pin);
  if err is not null then
    return json_build_object('ok', false, 'error', err);
  end if;
  select site_prod_pin_hash into h from public.profiles where id = auth.uid();
  if h is not null then
    if p_ancien is null or crypt(regexp_replace(p_ancien, '\D', '', 'g'), h) is distinct from h then
      return json_build_object('ok', false, 'error', 'Indiquez d’abord l’ancien code pour le remplacer.');
    end if;
  end if;
  a := regexp_replace(p_pin, '\D', '', 'g');
  update public.profiles set
    site_prod_pin_hash = crypt(a, gen_salt('bf', 8)),
    site_prod_pin_at = now(),
    site_prod_pin_echecs = 0,
    site_prod_pin_bloque_jusqua = null
  where id = auth.uid();
  return json_build_object('ok', true);
end
$$;

create or replace function public.mon_pin_site_prod_defini()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select site_prod_pin_hash is not null
    from public.profiles where id = auth.uid()
  ), false)
$$;

-- Déverrouille la maintenance prod : le PIN doit correspondre à un compte informatique actif.
create or replace function public.ouvrir_acces_site_prod_pin(p_pin text)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  a text;
  err text;
  dest uuid;
  h text;
  n int;
  bloque timestamptz;
begin
  err := public.pin_site_prod_invalide(p_pin);
  if err is not null then
    return json_build_object('ok', false, 'error', err);
  end if;
  a := regexp_replace(coalesce(p_pin, ''), '\D', '', 'g');

  -- Si un compte informatique est déjà connecté, on vérifie son PIN en priorité.
  if auth.uid() is not null and public.peut_definir_pin_site_prod() then
    select site_prod_pin_hash, site_prod_pin_bloque_jusqua, site_prod_pin_echecs
      into h, bloque, n
    from public.profiles where id = auth.uid();
    if h is null then
      return json_build_object('ok', false, 'error', 'Créez d’abord votre PIN dans votre profil.');
    end if;
    if bloque is not null and bloque > now() then
      return json_build_object('ok', false, 'error', 'Trop d’essais. Réessayez plus tard.');
    end if;
    if crypt(a, h) is distinct from h then
      n := coalesce(n, 0) + 1;
      update public.profiles set
        site_prod_pin_echecs = n,
        site_prod_pin_bloque_jusqua = case when n >= 5 then now() + interval '15 minutes' else site_prod_pin_bloque_jusqua end
      where id = auth.uid();
      return json_build_object('ok', false, 'error', 'Code incorrect.');
    end if;
    update public.profiles set site_prod_pin_echecs = 0, site_prod_pin_bloque_jusqua = null
    where id = auth.uid();
    return json_build_object('ok', true, 'minutes', 240);
  end if;

  -- Sans session : le PIN doit matcher un profil informatique qui l’a défini.
  select p.id, p.site_prod_pin_hash, p.site_prod_pin_bloque_jusqua, p.site_prod_pin_echecs
    into dest, h, bloque, n
  from public.profiles p
  where coalesce(p.actif, true)
    and p.site_prod_pin_hash is not null
    and (
      p.role::text = 'admin'
      or coalesce(p.fiche->'roles_asbl' ?| array['resp_informatique','resp_informatique_adjoint'], false)
    )
    and crypt(a, p.site_prod_pin_hash) = p.site_prod_pin_hash
  order by p.site_prod_pin_at desc nulls last
  limit 1;

  if dest is null then
    return json_build_object('ok', false, 'error', 'Code incorrect.');
  end if;
  if bloque is not null and bloque > now() then
    return json_build_object('ok', false, 'error', 'Trop d’essais. Réessayez plus tard.');
  end if;

  update public.profiles set site_prod_pin_echecs = 0, site_prod_pin_bloque_jusqua = null
  where id = dest;

  return json_build_object('ok', true, 'minutes', 240);
end
$$;

grant execute on function public.pin_site_prod_invalide(text) to authenticated, anon;
grant execute on function public.peut_definir_pin_site_prod() to authenticated;
grant execute on function public.definir_pin_site_prod(text, text) to authenticated;
grant execute on function public.mon_pin_site_prod_defini() to authenticated;
grant execute on function public.ouvrir_acces_site_prod_pin(text) to authenticated, anon;

notify pgrst, 'reload schema';
