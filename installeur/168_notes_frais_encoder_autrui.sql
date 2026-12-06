-- ════════════════════════════════════════════════════════════════════════════
--  Yves Jourdain, Carine Carlier, Ludovic Whenham : encoder des notes de frais
--  pour les volontaires (sans pour autant ouvrir tout le circuit trésorerie).
--  Idempotent. Après 167_notes_frais_communication_libelle.sql.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.peut_encoder_notes_autrui()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.est_tresorier_notes()
      or auth.uid() in (
        'f66320ba-40ec-4175-bf5f-2249c65e4056'::uuid, -- Yves Jourdain
        'c65277a7-305b-43e5-8e7f-5f8f60088899'::uuid, -- Carine Carlier
        '2630edce-7503-424d-80aa-d5c140b7aca1'::uuid  -- Ludovic Whenham
      );
$$;

comment on function public.peut_encoder_notes_autrui() is
  'Trésorerie, ou Yves / Carine / Ludovic : peuvent créer/modifier une note pour un autre volontaire.';

grant execute on function public.peut_encoder_notes_autrui() to authenticated;

-- Missions du mois pour la note d’un volontaire choisi
create or replace function public.missions_pour_note_frais(p_user uuid, p_mois int, p_annee int)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  res jsonb := '[]'::jsonb;
  r record;
  d date;
  lieu text;
  debut_m date;
  fin_m date;
begin
  if p_user is null or p_mois is null or p_annee is null then
    return '[]'::jsonb;
  end if;
  if not (p_user = auth.uid() or public.peut_encoder_notes_autrui()) then
    return '[]'::jsonb;
  end if;
  if p_mois < 1 or p_mois > 12 then return '[]'::jsonb; end if;

  debut_m := make_date(p_annee, p_mois, 1);
  fin_m := (debut_m + interval '1 month' - interval '1 day')::date;

  for r in
    select s.id, s.date_souhaitee, s.date_fin, s.date_realisee, s.dates_possibles,
           s.localisation, s.description, s.mission, s.statut
    from public.souhait_personnel sp
    join public.souhaits s on s.id = sp.souhait_id
    where sp.user_id = p_user
      and s.statut::text not in ('non_realise')
    order by coalesce(s.date_realisee, s.date_souhaitee)
  loop
    d := null;
    if r.date_realisee is not null and r.date_realisee between debut_m and fin_m then
      d := r.date_realisee;
    elsif r.date_souhaitee is not null and r.date_souhaitee between debut_m and fin_m then
      d := r.date_souhaitee;
    else
      select greatest(p.debut, debut_m) into d
      from public.periodes_d_un_souhait(r.dates_possibles, r.date_souhaitee, r.date_fin) p
      where p.debut <= fin_m and p.fin >= debut_m
      order by p.debut
      limit 1;
      if d is not null and (d < debut_m or d > fin_m) then
        d := null;
      end if;
    end if;
    if d is null then continue; end if;

    lieu := nullif(btrim(coalesce(r.localisation, '')), '');
    if lieu is null then
      lieu := nullif(btrim(split_part(coalesce(r.mission->>'dest_precisions', ''), E'\n', 1)), '');
    end if;
    if lieu is null then
      lieu := nullif(btrim(coalesce(r.mission->'dest_adresse'->>'localite', '')), '');
    end if;
    if lieu is null then
      lieu := nullif(left(btrim(coalesce(r.description, '')), 80), '');
    end if;

    res := res || jsonb_build_array(jsonb_build_object(
      'date', to_char(d, 'YYYY-MM-DD'),
      'activite', 'Souhait',
      'lieu', coalesce(lieu, ''),
      'souhait_id', r.id,
      'montant', 44.02
    ));
  end loop;

  return res;
end $$;

grant execute on function public.missions_pour_note_frais(uuid, int, int) to authenticated;

drop policy if exists notes_frais_select on public.notes_frais;
create policy notes_frais_select on public.notes_frais
  for select to authenticated
  using (user_id = auth.uid() or public.peut_encoder_notes_autrui());

drop policy if exists notes_frais_insert on public.notes_frais;
create policy notes_frais_insert on public.notes_frais
  for insert to authenticated
  with check (
    public.is_staff()
    and (user_id = auth.uid() or public.peut_encoder_notes_autrui())
    and statut = 'en_attente'
    and communication is null
    and demande_par is null
    and verifie_par is null
    and autorise_par is null
    and virement_par is null
  );

drop policy if exists notes_frais_update on public.notes_frais;
create policy notes_frais_update on public.notes_frais
  for update to authenticated
  using (
    (user_id = auth.uid() and statut in ('en_attente', 'refuse'))
    or (public.peut_encoder_notes_autrui() and not public.est_tresorier_notes() and statut in ('en_attente', 'refuse'))
    or (public.est_tresorier_notes() and statut <> 'paye')
  )
  with check (
    (
      user_id = auth.uid()
      and statut in ('en_attente', 'refuse')
      and not public.est_tresorier_notes()
    )
    or (
      public.peut_encoder_notes_autrui()
      and not public.est_tresorier_notes()
      and statut in ('en_attente', 'refuse')
    )
    or (public.est_tresorier_notes() and statut <> 'paye')
  );

notify pgrst, 'reload schema';
