-- Commandes de vêtements (payantes) — tailles ≠ fiche ; remises ≠ commandes.

create table if not exists public.commandes_vetements (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  type text not null default 'polo',
  libelle text not null default '',
  taille text not null default '',
  quantite int not null default 1 check (quantite > 0 and quantite <= 20),
  prix_unitaire numeric(10,2),
  montant numeric(10,2),
  statut text not null default 'demande'
    check (statut in ('demande', 'payee', 'commandee', 'livree', 'annulee')),
  notes text not null default '',
  paye_le date,
  commandee_le date,
  livree_le date,
  created_by uuid references public.profiles(id) on delete set null,
  traite_par uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists commandes_vetements_profile_idx
  on public.commandes_vetements (profile_id, created_at desc);

create index if not exists commandes_vetements_statut_idx
  on public.commandes_vetements (statut, created_at desc);

alter table public.commandes_vetements enable row level security;

revoke all on table public.commandes_vetements from public, anon;
grant select, insert, update on table public.commandes_vetements to authenticated, service_role;

drop policy if exists commandes_vetements_select on public.commandes_vetements;
create policy commandes_vetements_select on public.commandes_vetements
  for select to authenticated
  using (profile_id = auth.uid() or public.peut_gerer_fiches());

drop policy if exists commandes_vetements_insert on public.commandes_vetements;
create policy commandes_vetements_insert on public.commandes_vetements
  for insert to authenticated
  with check (
    public.is_staff()
    and statut = 'demande'
    and (profile_id = auth.uid() or public.peut_gerer_fiches())
  );

drop policy if exists commandes_vetements_update on public.commandes_vetements;
create policy commandes_vetements_update on public.commandes_vetements
  for update to authenticated
  using (
    public.peut_gerer_fiches()
    or (profile_id = auth.uid() and statut = 'demande')
  )
  with check (
    public.peut_gerer_fiches()
    or (profile_id = auth.uid() and statut in ('demande', 'annulee'))
  );

create or replace function public.commandes_vetements_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

drop trigger if exists commandes_vetements_touch on public.commandes_vetements;
create trigger commandes_vetements_touch
  before update on public.commandes_vetements
  for each row execute function public.commandes_vetements_touch();

-- Livraison : marque livrée + ajoute une ligne de remise dans fiche.dotation.vetements.
create or replace function public.livrer_commande_vetement(p_id uuid, p_livree_le date default current_date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.commandes_vetements%rowtype;
  f jsonb;
  vet jsonb;
  ligne jsonb;
begin
  if not public.peut_gerer_fiches() then
    return jsonb_build_object('ok', false, 'error', 'Droit RH requis.');
  end if;

  select * into c from public.commandes_vetements where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Commande introuvable.');
  end if;
  if c.statut = 'annulee' then
    return jsonb_build_object('ok', false, 'error', 'Commande annulée.');
  end if;
  if c.statut = 'livree' then
    return jsonb_build_object('ok', true, 'deja', true);
  end if;

  update public.commandes_vetements
  set statut = 'livree',
      livree_le = coalesce(p_livree_le, current_date),
      traite_par = auth.uid()
  where id = p_id;

  select coalesce(fiche, '{}'::jsonb) into f from public.profiles where id = c.profile_id for update;
  vet := coalesce(f->'dotation'->'vetements', '[]'::jsonb);
  if jsonb_typeof(vet) <> 'array' then vet := '[]'::jsonb; end if;

  ligne := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'type', c.type,
    'libelle', coalesce(c.libelle, ''),
    'taille', coalesce(c.taille, ''),
    'date_remise', coalesce(p_livree_le, current_date)::text,
    'notes', case
      when coalesce(c.notes, '') <> '' then c.notes
      else 'Commande ' || left(c.id::text, 8)
    end,
    'origine', 'commande',
    'commande_id', c.id::text
  );
  vet := vet || jsonb_build_array(ligne);

  f := jsonb_set(
    jsonb_set(
      coalesce(f, '{}'::jsonb),
      '{dotation}',
      coalesce(f->'dotation', '{"vetements":[],"badge_nominatif":{"recu":false},"badges_institution":[]}'::jsonb),
      true
    ),
    '{dotation,vetements}',
    vet,
    true
  );

  update public.profiles set fiche = f where id = c.profile_id;

  return jsonb_build_object('ok', true, 'commande_id', c.id, 'profile_id', c.profile_id);
end
$$;

revoke all on function public.livrer_commande_vetement(uuid, date) from public, anon;
grant execute on function public.livrer_commande_vetement(uuid, date) to authenticated, service_role;

comment on table public.commandes_vetements is
  'Commandes de vêtements payées par le volontaire (polo, etc.). Les tailles vivent dans profiles.fiche.tailles ; la remise livrée alimente fiche.dotation.vetements.';

notify pgrst, 'reload schema';
