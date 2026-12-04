-- Équipe pluri : personne de garde + n° de garde, rappel e-mail la veille.

create or replace function public.tel_garde_equipe_pluri(e jsonb)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(btrim(e->>coalesce(nullif(e->>'tel_garde', ''), 'tel')), ''),
    nullif(btrim(e->>'tel'), ''),
    nullif(btrim(e->>'tel2'), ''),
    nullif(btrim(e->>'tel3'), '')
  );
$$;

create or replace function public.personne_garde_equipe_pluri(m jsonb)
returns json
language sql
stable
as $$
  select coalesce((
    select json_build_object(
      'nom', nullif(trim(both from concat_ws(' ', nullif(e->>'prenom', ''), nullif(e->>'nom', ''))), ''),
      'tel', public.tel_garde_equipe_pluri(e),
      'email', coalesce(
        nullif(btrim(e->>'email'), ''),
        (
          select nullif(btrim(coalesce(a.data->>'email', '')), '')
          from public.annuaire a
          where a.id = nullif(e->>'annuaire_id', '')::uuid
          limit 1
        )
      ),
      'role', e->>'role',
      'annuaire_id', e->>'annuaire_id'
    )
    from jsonb_array_elements(coalesce(m->'equipe_pluri', '[]'::jsonb)) e
    where coalesce((e->>'de_garde')::boolean, false)
      and public.tel_garde_equipe_pluri(e) is not null
    limit 1
  ), (
    select json_build_object(
      'nom', nullif(trim(both from concat_ws(' ', nullif(e->>'prenom', ''), nullif(e->>'nom', ''))), ''),
      'tel', public.tel_garde_equipe_pluri(e),
      'email', coalesce(
        nullif(btrim(e->>'email'), ''),
        (
          select nullif(btrim(coalesce(a.data->>'email', '')), '')
          from public.annuaire a
          where a.id = nullif(e->>'annuaire_id', '')::uuid
          limit 1
        )
      ),
      'role', e->>'role',
      'annuaire_id', e->>'annuaire_id'
    )
    from jsonb_array_elements(coalesce(m->'equipe_pluri', '[]'::jsonb)) e
    where e->>'role' = 'medecin'
      and e->>'type_medecin' = 'garde'
      and public.tel_garde_equipe_pluri(e) is not null
    limit 1
  ), json_build_object('nom', null, 'tel', null, 'email', null))
$$;

create or replace function public.medecin_equipe_pluri(m jsonb)
returns json
language sql
stable
as $$
  select coalesce(
    (
      select json_build_object(
        'nom', g->>'nom',
        'tel', g->>'tel'
      )
      from (select public.personne_garde_equipe_pluri(m) as g) x
      where nullif(btrim(g->>'tel'), '') is not null
    ),
    (
      select json_build_object(
        'nom', nullif(trim(both from concat_ws(' ', nullif(e->>'prenom', ''), nullif(e->>'nom', ''))), ''),
        'tel', public.tel_garde_equipe_pluri(e)
      )
      from jsonb_array_elements(coalesce(m->'equipe_pluri', '[]'::jsonb)) e
      where e->>'role' = 'medecin'
        and public.tel_garde_equipe_pluri(e) is not null
      limit 1
    ),
    json_build_object('nom', null, 'tel', null)
  )
$$;

create or replace function public.ha_mail_hook_ok(p_secret text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, vault
as $$
declare
  hook text;
begin
  select decrypted_secret into hook
  from vault.decrypted_secrets
  where name in ('ha_mail_hook_secret', 'ha_push_hook_secret')
  order by case when name = 'ha_mail_hook_secret' then 0 else 1 end
  limit 1;
  if hook is null or length(btrim(hook)) = 0 then
    return false;
  end if;
  return btrim(coalesce(p_secret, '')) = btrim(hook);
end
$$;

revoke all on function public.ha_mail_hook_ok(text) from public, anon, authenticated;
grant execute on function public.ha_mail_hook_ok(text) to service_role;

create table if not exists public.emails_garde_envoyes (
  souhait_id uuid primary key references public.souhaits(id) on delete cascade,
  email text not null,
  envoye_at timestamptz not null default now()
);

alter table public.emails_garde_envoyes enable row level security;

create or replace function public.envoyer_rappel_garde_souhait(p_souhait uuid)
returns boolean
language plpgsql
security definer
set search_path = public, net, extensions, vault
as $$
declare
  s public.souhaits;
  g json;
  hook text;
  email text;
  nom text;
  tel text;
  dates text;
  benef text;
begin
  select * into s from public.souhaits where id = p_souhait;
  if not found then return false; end if;
  g := public.personne_garde_equipe_pluri(s.mission);
  email := nullif(btrim(g->>'email'), '');
  nom := nullif(btrim(g->>'nom'), '');
  tel := nullif(btrim(g->>'tel'), '');
  if email is null or position('@' in email) = 0 then
    return false;
  end if;
  if exists (
    select 1 from public.emails_garde_envoyes e
    where e.souhait_id = s.id
      and e.envoye_at > now() - interval '36 hours'
  ) then
    return false;
  end if;

  select decrypted_secret into hook from vault.decrypted_secrets
  where name in ('ha_mail_hook_secret', 'ha_push_hook_secret')
  order by case when name = 'ha_mail_hook_secret' then 0 else 1 end
  limit 1;
  if hook is null or length(btrim(hook)) = 0 then
    return false;
  end if;

  dates := public.fmt_dates_souhait(s);
  benef := nullif(trim(both from concat_ws(' ', s.beneficiaire_prenom, s.beneficiaire_nom)), '');

  insert into public.emails_garde_envoyes(souhait_id, email, envoye_at)
  values (s.id, email, now())
  on conflict (souhait_id) do update
    set email = excluded.email,
        envoye_at = excluded.envoye_at;

  begin
    perform net.http_post(
      url := 'https://vppmvjqbzdeftrhdoert.supabase.co/functions/v1/envoyer-invitation',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', 'sb_publishable_A_Bu4P4-Fn-sy3xF58U4Cg_kJ_aLSIH',
        'Authorization', 'Bearer sb_publishable_A_Bu4P4-Fn-sy3xF58U4Cg_kJ_aLSIH',
        'x-ha-mail-secret', btrim(hook)
      ),
      body := jsonb_build_object(
        'action', 'rappel_garde',
        'email', email,
        'destinataire_nom', coalesce(nom, ''),
        'tel_garde', coalesce(tel, ''),
        'souhait_id', s.id,
        'dates', dates,
        'beneficiaire', coalesce(benef, 'le bénéficiaire'),
        'tel_asbl', '+32 4 277 36 42'
      )
    );
  exception when others then
    return false;
  end;
  return true;
end
$$;

revoke all on function public.envoyer_rappel_garde_souhait(uuid) from public, anon, authenticated;
grant execute on function public.envoyer_rappel_garde_souhait(uuid) to service_role;

create or replace function public.notifier_emails_garde_veille()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.souhaits;
  n int := 0;
begin
  for s in
    select so.*
    from public.souhaits so
    where coalesce(so.fictif, false) = false
      and coalesce(so.mission->>'demo_cle', '') = ''
      and so.statut::text not in ('annule', 'non_realise', 'realise', 'demande_info_externe')
      and public.souhait_commence_le(so, current_date + 1)
      and coalesce(public.personne_garde_equipe_pluri(so.mission)->>'email', '') <> ''
  loop
    if public.envoyer_rappel_garde_souhait(s.id) then
      n := n + 1;
    end if;
  end loop;
  return n;
end
$$;

revoke all on function public.notifier_emails_garde_veille() from public, anon, authenticated;
grant execute on function public.notifier_emails_garde_veille() to service_role;

-- Job dédié (ne remplace pas le digest existant).
do $$
begin
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'ha-emails-garde-veille';
exception when others then null;
end $$;

do $$
begin
  perform cron.schedule('ha-emails-garde-veille', '30 6 * * *', $c$select public.notifier_emails_garde_veille()$c$);
exception when others then
  raise notice 'cron ha-emails-garde-veille non planifié: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
