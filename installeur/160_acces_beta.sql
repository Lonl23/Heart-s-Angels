-- Accès à la bêta (appbetaapp) : refusé par défaut, accordé fiche par fiche (IT).

alter table public.profiles
  add column if not exists acces_beta boolean not null default false;

comment on column public.profiles.acces_beta is
  'true = autorisé sur appbetaapp.heartsangels.be ; false = bloqué sur la bêta.';

-- Les volontaires ne peuvent pas s’auto-accorder la bêta.
revoke update (acces_beta) on table public.profiles from authenticated;

-- IT / présidence déjà connus : accès bêta d’emblée.
update public.profiles p
set acces_beta = true
where coalesce(p.acces_beta, false) = false
  and (
    p.role::text = 'admin'
    or coalesce(p.fiche->'roles_asbl' ?| array[
      'resp_informatique', 'resp_informatique_adjoint',
      'president', 'vice_president', 'administrateur_asbl'
    ], false)
  );

create or replace function public.peut_regler_acces_beta()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select p.role::text = 'admin'
        or coalesce(p.fiche->'roles_asbl' ?| array[
          'resp_informatique', 'resp_informatique_adjoint',
          'president', 'vice_president', 'administrateur_asbl'
        ], false)
    from public.profiles p
    where p.id = auth.uid() and coalesce(p.actif, true)
  ), false);
$$;

revoke all on function public.peut_regler_acces_beta() from public;
grant execute on function public.peut_regler_acces_beta() to authenticated;

create or replace function public.definir_acces_beta(p_user uuid, p_acces boolean)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return json_build_object('ok', false, 'error', 'Non authentifié.');
  end if;
  if not public.peut_regler_acces_beta() then
    return json_build_object('ok', false, 'error', 'Réservé à l’informatique / présidence.');
  end if;
  if p_user is null then
    return json_build_object('ok', false, 'error', 'Utilisateur manquant.');
  end if;
  update public.profiles
  set acces_beta = coalesce(p_acces, false)
  where id = p_user;
  if not found then
    return json_build_object('ok', false, 'error', 'Profil introuvable.');
  end if;
  return json_build_object('ok', true, 'acces_beta', coalesce(p_acces, false));
end;
$$;

revoke all on function public.definir_acces_beta(uuid, boolean) from public;
grant execute on function public.definir_acces_beta(uuid, boolean) to authenticated;

-- Realtime : bascule HS immédiate sur la prod.
do $$
begin
  begin
    alter publication supabase_realtime add table public.app_modules_maintenance;
  exception
    when duplicate_object then null;
    when undefined_object then null;
  end;
end $$;

notify pgrst, 'reload schema';
