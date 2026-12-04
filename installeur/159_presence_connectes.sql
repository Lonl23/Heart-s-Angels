-- Présence des sessions connectées (vue IT en temps réel).
-- dernier_vu récent = considéré en ligne.

create table if not exists public.app_presence (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  dernier_vu  timestamptz not null default now(),
  chemin      text,
  hote        text,
  client      text,
  role        text,
  nom         text,
  prenom      text
);

comment on table public.app_presence is
  'Dernière activité connue par compte (heartbeat client). IT : liste des connectés.';

create index if not exists app_presence_dernier_vu_idx
  on public.app_presence (dernier_vu desc);

alter table public.app_presence enable row level security;

drop policy if exists app_presence_select_it on public.app_presence;
create policy app_presence_select_it on public.app_presence
  for select to authenticated
  using (public.peut_gerer_helpdesk());

drop policy if exists app_presence_select_self on public.app_presence;
create policy app_presence_select_self on public.app_presence
  for select to authenticated
  using (user_id = auth.uid());

-- Écritures uniquement via RPC (évite spoof d’identité).
revoke insert, update, delete on public.app_presence from authenticated, anon;
grant select on public.app_presence to authenticated;

create or replace function public.toucher_presence(
  p_chemin text default null,
  p_hote text default null,
  p_client text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  p public.profiles%rowtype;
begin
  if uid is null then
    return;
  end if;
  select * into p from public.profiles where id = uid;
  insert into public.app_presence as pr (
    user_id, dernier_vu, chemin, hote, client, role, nom, prenom
  ) values (
    uid,
    now(),
    left(coalesce(p_chemin, ''), 200),
    left(coalesce(p_hote, ''), 120),
    left(coalesce(p_client, ''), 180),
    coalesce(p.role::text, null),
    p.nom,
    p.prenom
  )
  on conflict (user_id) do update set
    dernier_vu = excluded.dernier_vu,
    chemin = excluded.chemin,
    hote = excluded.hote,
    client = excluded.client,
    role = excluded.role,
    nom = excluded.nom,
    prenom = excluded.prenom;
end;
$$;

revoke all on function public.toucher_presence(text, text, text) from public;
grant execute on function public.toucher_presence(text, text, text) to authenticated;

create or replace function public.liste_presence_connectes(p_secondes int default 120)
returns table (
  user_id uuid,
  dernier_vu timestamptz,
  chemin text,
  hote text,
  client text,
  role text,
  nom text,
  prenom text,
  secondes int
)
language sql
stable
security definer
set search_path = public
as $$
  select
    pr.user_id,
    pr.dernier_vu,
    pr.chemin,
    pr.hote,
    pr.client,
    pr.role,
    pr.nom,
    pr.prenom,
    greatest(0, floor(extract(epoch from (now() - pr.dernier_vu)))::int) as secondes
  from public.app_presence pr
  where public.peut_gerer_helpdesk()
    and pr.dernier_vu >= now() - make_interval(secs => greatest(30, least(coalesce(p_secondes, 120), 3600)))
  order by pr.dernier_vu desc;
$$;

revoke all on function public.liste_presence_connectes(int) from public;
grant execute on function public.liste_presence_connectes(int) to authenticated;

-- Temps réel pour la page IT.
do $$
begin
  begin
    alter publication supabase_realtime add table public.app_presence;
  exception
    when duplicate_object then null;
    when undefined_object then null;
  end;
end $$;

insert into public.app_modules_maintenance (module_key, actif)
values ('connectes', true)
on conflict (module_key) do nothing;

notify pgrst, 'reload schema';
