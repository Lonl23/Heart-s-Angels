-- ════════════════════════════════════════════════════════════════════════════
--  E-mail de connexion éditable (fiche volontaire) + sync auth.users
--  L’e-mail perso reste dans fiche.email_perso (indépendant).
--  Idempotent.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.changer_email_connexion(p_user_id uuid, p_email text)
returns json
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
  v_cur text;
begin
  if auth.uid() is null then
    return json_build_object('ok', false, 'error', 'non authentifié');
  end if;
  if p_user_id is null then
    return json_build_object('ok', false, 'error', 'utilisateur manquant');
  end if;
  if not public.peut_gerer_fiches() and not public.is_admin() then
    return json_build_object('ok', false, 'error', 'seul le staff peut changer l’e-mail de connexion');
  end if;

  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return json_build_object('ok', false, 'error', 'e-mail de connexion invalide');
  end if;

  if exists (
    select 1 from public.profiles
    where lower(btrim(email)) = v_email and id is distinct from p_user_id
  ) then
    return json_build_object('ok', false, 'error', 'cet e-mail de connexion est déjà utilisé');
  end if;

  if exists (
    select 1 from auth.users
    where lower(email) = v_email and id is distinct from p_user_id
  ) then
    return json_build_object('ok', false, 'error', 'cet e-mail existe déjà sur un compte');
  end if;

  select lower(btrim(coalesce(email, ''))) into v_cur from public.profiles where id = p_user_id;
  if not found then
    return json_build_object('ok', false, 'error', 'fiche introuvable');
  end if;

  update public.profiles
  set email = v_email, updated_at = now()
  where id = p_user_id;

  -- Compte auth présent : synchroniser (sinon fiche seule / invitation future).
  if exists (select 1 from auth.users where id = p_user_id) then
    update auth.users
    set email = v_email,
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        updated_at = now()
    where id = p_user_id;

    update auth.identities
    set identity_data = coalesce(identity_data, '{}'::jsonb)
          || jsonb_build_object('email', v_email, 'email_verified', true),
        updated_at = now()
    where user_id = p_user_id and provider = 'email';
  end if;

  return json_build_object('ok', true, 'email', v_email, 'avant', nullif(v_cur, ''));
end;
$$;

revoke all on function public.changer_email_connexion(uuid, text) from public, anon;
grant execute on function public.changer_email_connexion(uuid, text) to authenticated;

comment on function public.changer_email_connexion(uuid, text) is
  'Staff RH : change l’e-mail de connexion (profiles + auth) sans toucher à fiche.email_perso.';
