-- Renouvellement cotisation AG : mail auto le 1er décembre
-- aux membres effectifs (en ordre de cotisation pour l’année en cours).

create table if not exists public.emails_renouvellement_adhesion (
  user_id uuid not null references public.profiles(id) on delete cascade,
  annee_cible int not null check (annee_cible >= 1990 and annee_cible <= 2100),
  email text not null,
  envoye_at timestamptz not null default now(),
  primary key (user_id, annee_cible)
);

alter table public.emails_renouvellement_adhesion enable row level security;

revoke all on table public.emails_renouvellement_adhesion from public, anon, authenticated;
grant select, insert, update, delete on table public.emails_renouvellement_adhesion to service_role;

create or replace function public.envoyer_renouvellement_adhesion_annuel()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  hook text;
  annee int := extract(year from (now() at time zone 'Europe/Brussels'))::int;
begin
  -- Uniquement le 1er décembre (heure Bruxelles).
  if to_char(now() at time zone 'Europe/Brussels', 'MM-DD') <> '12-01' then
    return 0;
  end if;

  select decrypted_secret into hook
  from vault.decrypted_secrets
  where name in ('ha_mail_hook_secret', 'ha_push_hook_secret')
  order by case when name = 'ha_mail_hook_secret' then 0 else 1 end
  limit 1;

  if hook is null or length(btrim(hook)) = 0 then
    raise notice 'envoyer_renouvellement_adhesion_annuel: secret mail absent';
    return 0;
  end if;

  perform net.http_post(
    url := 'https://vppmvjqbzdeftrhdoert.supabase.co/functions/v1/envoyer-invitation',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'sb_publishable_A_Bu4P4-Fn-sy3xF58U4Cg_kJ_aLSIH',
      'Authorization', 'Bearer sb_publishable_A_Bu4P4-Fn-sy3xF58U4Cg_kJ_aLSIH',
      'x-ha-mail-secret', btrim(hook)
    ),
    body := jsonb_build_object(
      'action', 'renouvellement_adhesion',
      'annee', annee,
      'force', false
    )
  );
  return 1;
exception when others then
  raise notice 'envoyer_renouvellement_adhesion_annuel: %', sqlerrm;
  return 0;
end
$$;

revoke all on function public.envoyer_renouvellement_adhesion_annuel() from public, anon, authenticated;
grant execute on function public.envoyer_renouvellement_adhesion_annuel() to service_role;

do $$
begin
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'ha-renouvellement-adhesion';
exception when others then null;
end $$;

do $$
begin
  -- Tous les jours à 7h30 Bruxelles (≈ 6h30 UTC en hiver) ; la fonction ne tire que le 1/12.
  perform cron.schedule(
    'ha-renouvellement-adhesion',
    '30 6 * * *',
    $c$select public.envoyer_renouvellement_adhesion_annuel()$c$
  );
exception when others then
  raise notice 'cron ha-renouvellement-adhesion non planifié: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
