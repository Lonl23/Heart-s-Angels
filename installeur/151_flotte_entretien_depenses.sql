-- Flotte : entretien / CT patients (6 mois) / dépenses (carburant + réparations)

alter table public.plaques_vehicules
  add column if not exists transporte_patients boolean not null default true,
  add column if not exists entretien_tous_les_mois int,
  add column if not exists entretien_tous_les_km int,
  add column if not exists entretien_dernier_le date,
  add column if not exists entretien_dernier_km numeric;

comment on column public.plaques_vehicules.transporte_patients is
  'Ambulance / transport patients → contrôle technique tous les 6 mois.';
comment on column public.plaques_vehicules.entretien_tous_les_mois is
  'Intervalle entretien (durée), ex. 12.';
comment on column public.plaques_vehicules.entretien_tous_les_km is
  'Intervalle entretien (km), ex. 15000.';

-- Défaut ambulance : CT 6 mois implicite via transporte_patients
update public.plaques_vehicules
set transporte_patients = true
where public.normaliser_plaque(plaque) = '2BNZ474'
  and transporte_patients is distinct from true;

create table if not exists public.vehicule_depenses (
  id uuid primary key default gen_random_uuid(),
  vehicule_id uuid not null references public.plaques_vehicules(id) on delete cascade,
  type text not null check (type in ('carburant', 'reparation', 'autre')),
  montant numeric(12, 2) not null check (montant >= 0),
  date_depense date not null default (current_date),
  libelle text,
  document_path text,
  document_nom text,
  document_mime text,
  souhait_id uuid,
  ticket_slot text,
  ticket_photo_id text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create index if not exists vehicule_depenses_vehicule_idx
  on public.vehicule_depenses (vehicule_id, date_depense desc);

create unique index if not exists vehicule_depenses_ticket_uq
  on public.vehicule_depenses (vehicule_id, souhait_id, ticket_slot)
  where souhait_id is not null and ticket_slot is not null;

alter table public.vehicule_depenses enable row level security;

drop policy if exists vehicule_depenses_select on public.vehicule_depenses;
create policy vehicule_depenses_select on public.vehicule_depenses
  for select to authenticated
  using (public.is_staff() and (public.peut_gerer_stock() or public.peut_gerer_app()));

drop policy if exists vehicule_depenses_write on public.vehicule_depenses;
create policy vehicule_depenses_write on public.vehicule_depenses
  for all to authenticated
  using (public.is_staff() and (public.peut_gerer_stock() or public.peut_gerer_app()))
  with check (public.is_staff() and (public.peut_gerer_stock() or public.peut_gerer_app()));

grant select, insert, update, delete on public.vehicule_depenses to authenticated;
grant all on public.vehicule_depenses to service_role;

-- Totaux + tickets mission (avec ou sans montant)
create or replace function public.resume_depenses_vehicule(p_plaque text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cle text := public.normaliser_plaque(p_plaque);
  vid uuid;
  total numeric := 0;
  par_type json;
  lignes json;
  tickets json;
begin
  if not public.is_staff() then
    return json_build_object('ok', false, 'error', 'accès refusé');
  end if;
  if cle is null or cle = '' then
    return json_build_object('ok', true, 'total', 0, 'lignes', '[]'::json, 'tickets', '[]'::json);
  end if;

  select id into vid
  from public.plaques_vehicules
  where public.normaliser_plaque(plaque) = cle
  limit 1;

  if vid is not null then
    select coalesce(sum(montant), 0) into total
    from public.vehicule_depenses where vehicule_id = vid;

    select coalesce(json_object_agg(t, s), '{}'::json) into par_type
    from (
      select type as t, sum(montant) as s
      from public.vehicule_depenses
      where vehicule_id = vid
      group by type
    ) x;

    select coalesce(json_agg(row_to_json(d) order by d.date_depense desc, d.created_at desc), '[]'::json)
    into lignes
    from public.vehicule_depenses d
    where d.vehicule_id = vid;
  else
    par_type := '{}'::json;
    lignes := '[]'::json;
  end if;

  select coalesce(json_agg(x order by x.at desc nulls last), '[]'::json) into tickets
  from (
    select
      s.id as souhait_id,
      coalesce(
        nullif(trim(concat_ws(' ', s.beneficiaire_prenom, s.beneficiaire_nom)), ''),
        'Mission'
      ) as titre,
      s.date_souhaitee,
      vx->>'id' as vecteur_id,
      vx->>'plaque' as plaque,
      slot.slot as ticket_slot,
      slot.meta as meta,
      case
        when (slot.meta->>'montant') ~ '^[0-9]+([.,][0-9]+)?$'
          then replace(slot.meta->>'montant', ',', '.')::numeric
        else null
      end as montant,
      coalesce(nullif(slot.meta->>'at', '')::timestamptz, s.updated_at) as at
    from public.souhaits s
    cross join lateral jsonb_array_elements(coalesce(s.mission->'vecteurs', '[]'::jsonb)) vx
    cross join lateral (
      select * from (values
        ('ticket_carburant', s.mission->'terrain_photos'->(vx->>'id')->'ticket_carburant'),
        ('ticket_carburant_matin', s.mission->'terrain_photos'->(vx->>'id')->'ticket_carburant_matin')
      ) as t(slot, meta)
    ) slot
    where coalesce(s.fictif, false) is not true
      and coalesce(s.mission->>'demo_cle', '') = ''
      and public.normaliser_plaque(vx->>'plaque') = cle
      and slot.meta is not null
      and jsonb_typeof(slot.meta) = 'object'
      and nullif(slot.meta->>'path', '') is not null
    order by at desc nulls last
    limit 40
  ) x;

  return json_build_object(
    'ok', true,
    'vehicule_id', vid,
    'total', total,
    'par_type', par_type,
    'lignes', lignes,
    'tickets', tickets
  );
end $$;

grant execute on function public.resume_depenses_vehicule(text) to authenticated;

-- Enregistrer / mettre à jour le montant d’un ticket mission → dépense flotte
create or replace function public.sauver_montant_ticket_carburant(
  p_souhait uuid,
  p_vecteur text,
  p_slot text,
  p_montant numeric,
  p_plaque text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb;
  meta jsonb;
  plaque text;
  cle text;
  vid uuid;
  id_dep uuid;
  date_d date;
begin
  if auth.uid() is null then
    return json_build_object('ok', false, 'error', 'non authentifié');
  end if;
  if p_slot is distinct from 'ticket_carburant' and p_slot is distinct from 'ticket_carburant_matin' then
    return json_build_object('ok', false, 'error', 'slot invalide');
  end if;
  if p_montant is null or p_montant < 0 then
    return json_build_object('ok', false, 'error', 'montant invalide');
  end if;

  select coalesce(mission, '{}'::jsonb) into m from public.souhaits where id = p_souhait for update;
  if m is null then
    return json_build_object('ok', false, 'error', 'souhait introuvable');
  end if;

  meta := m->'terrain_photos'->p_vecteur->p_slot;
  if meta is null or jsonb_typeof(meta) <> 'object' or nullif(meta->>'path', '') is null then
    return json_build_object('ok', false, 'error', 'ticket introuvable');
  end if;

  meta := meta || jsonb_build_object('montant', p_montant);
  m := public._jsonb_set_path(m, array['terrain_photos', p_vecteur, p_slot], meta);
  update public.souhaits set mission = m where id = p_souhait;

  plaque := coalesce(nullif(trim(p_plaque), ''), (
    select vx->>'plaque'
    from jsonb_array_elements(coalesce(m->'vecteurs', '[]'::jsonb)) vx
    where vx->>'id' = p_vecteur
    limit 1
  ));
  cle := public.normaliser_plaque(plaque);
  if cle is null or cle = '' then
    return json_build_object('ok', true, 'mission_ok', true, 'depense', null);
  end if;

  select id into vid from public.plaques_vehicules
  where public.normaliser_plaque(plaque) = cle limit 1;
  if vid is null then
    insert into public.plaques_vehicules (plaque, transporte_patients)
    values (trim(plaque), true)
    returning id into vid;
  end if;

  date_d := coalesce((meta->>'at')::timestamptz::date, current_date);

  insert into public.vehicule_depenses as d (
    vehicule_id, type, montant, date_depense, libelle,
    document_path, document_nom, document_mime,
    souhait_id, ticket_slot, ticket_photo_id, created_by
  ) values (
    vid, 'carburant', p_montant, date_d,
    case when p_slot = 'ticket_carburant_matin' then 'Ticket carburant (matin)' else 'Ticket carburant' end,
    meta->>'path', null, 'image/jpeg',
    p_souhait, p_slot, meta->>'id', auth.uid()
  )
  on conflict (vehicule_id, souhait_id, ticket_slot) where souhait_id is not null and ticket_slot is not null
  do update set
    montant = excluded.montant,
    date_depense = excluded.date_depense,
    document_path = excluded.document_path,
    ticket_photo_id = excluded.ticket_photo_id
  returning id into id_dep;

  return json_build_object('ok', true, 'depense_id', id_dep, 'vehicule_id', vid);
end $$;

grant execute on function public.sauver_montant_ticket_carburant(uuid, text, text, numeric, text) to authenticated;

notify pgrst, 'reload schema';
