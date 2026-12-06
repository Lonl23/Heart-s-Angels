-- Destinataires auto du rapport logistique (coord. logistique + transport)
-- + autorisation d’envoi pour l’équipage / staff en fin de mission.

create table if not exists public.envois_rapport_logistique (
  id uuid primary key default gen_random_uuid(),
  souhait_id uuid not null references public.souhaits(id) on delete cascade,
  expediteur_id uuid references public.profiles(id) on delete set null,
  email text not null,
  destinataire_prenom text,
  destinataire_nom text,
  created_at timestamptz not null default now()
);

create index if not exists envois_rapport_logistique_souhait_idx
  on public.envois_rapport_logistique (souhait_id, created_at desc);

alter table public.envois_rapport_logistique enable row level security;

revoke all on table public.envois_rapport_logistique from public, anon;
grant select, insert on table public.envois_rapport_logistique to authenticated, service_role;

create or replace function public.emails_coords_logistique_transport()
returns table (id uuid, email text, prenom text, nom text, role_asbl text)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  roles text[] := array[
    'resp_logistique', 'resp_logistique_adjoint',
    'coord_transport', 'coord_transport_adjoint'
  ];
begin
  return query
  select
    p.id,
    lower(trim(coalesce(nullif(trim(p.email), ''), nullif(trim(u.email), ''), ''))) as email,
    p.prenom,
    p.nom,
    (
      select r
      from jsonb_array_elements_text(coalesce(p.fiche->'roles_asbl', '[]'::jsonb)) r
      where r = any (roles)
      order by case r
        when 'resp_logistique' then 0
        when 'coord_transport' then 1
        when 'resp_logistique_adjoint' then 2
        else 3
      end
      limit 1
    ) as role_asbl
  from public.profiles p
  left join auth.users u on u.id = p.id
  where coalesce(p.actif, true)
    and p.role::text is distinct from 'partenaire'
    and coalesce(p.fiche->'roles_asbl' ?| roles, false)
    and coalesce(nullif(trim(p.email), ''), nullif(trim(u.email), ''), '') like '%@%';
end
$$;

revoke all on function public.emails_coords_logistique_transport() from public, anon;
grant execute on function public.emails_coords_logistique_transport() to authenticated, service_role;

comment on function public.emails_coords_logistique_transport is
  'E-mails des coordinateurs logistique et transport (et adjoints) pour le rapport logistique auto.';

create or replace function public.autoriser_envoi_rapport_logistique(p_souhait uuid, p_user uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  roles text[] := array[
    'resp_logistique', 'resp_logistique_adjoint',
    'coord_transport', 'coord_transport_adjoint',
    'president', 'vice_president',
    'resp_informatique', 'resp_informatique_adjoint'
  ];
begin
  if p_user is null or p_souhait is null then return false; end if;
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    if auth.uid() is null or auth.uid() is distinct from p_user then
      return false;
    end if;
  end if;

  return exists (
    select 1 from public.profiles p
    where p.id = p_user
      and coalesce(p.actif, true)
      and (
        p.role::text in ('admin', 'president', 'coordinateur')
        or coalesce(p.fiche->'roles_asbl' ?| roles, false)
        or exists (
          select 1 from public.souhait_personnel sp
          where sp.souhait_id = p_souhait and sp.user_id = p_user
        )
      )
  );
end
$$;

revoke all on function public.autoriser_envoi_rapport_logistique(uuid, uuid) from public, anon;
grant execute on function public.autoriser_envoi_rapport_logistique(uuid, uuid) to authenticated, service_role;

drop policy if exists envois_rapport_logistique_select on public.envois_rapport_logistique;
create policy envois_rapport_logistique_select on public.envois_rapport_logistique
  for select to authenticated
  using (
    public.autoriser_envoi_rapport_logistique(souhait_id, auth.uid())
    or expediteur_id = auth.uid()
  );

drop policy if exists envois_rapport_logistique_insert on public.envois_rapport_logistique;
create policy envois_rapport_logistique_insert on public.envois_rapport_logistique
  for insert to authenticated
  with check (
    expediteur_id = auth.uid()
    and public.autoriser_envoi_rapport_logistique(souhait_id, auth.uid())
  );

notify pgrst, 'reload schema';
