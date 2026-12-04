-- Calendrier dispos : ville de prise en charge (pas la base), hors souhaits de formation.

drop function if exists public.calendrier_missions(date, date);
create or replace function public.calendrier_missions(p_debut date, p_fin date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  restreint boolean;
  resultat jsonb := '[]'::jsonb;
  r record;
  per record;
  cov record;
  requis text[];
  couverts text[];
  besoin_nm boolean;
  lieu text;
  act text;
  acts jsonb;
  ville text;
  brut jsonb;
  pec_type text;
begin
  if p_debut is null or p_fin is null then return '[]'::jsonb; end if;
  restreint := public.calendrier_non_med_restreint();

  for r in
    select s.id, s.date_souhaitee, s.date_fin, s.dates_possibles, s.courte_duree, s.heure_depart, s.heure_retour,
           s.localisation, s.description, s.statut, s.mission, s.fictif,
           s.beneficiaire_adresse
    from public.souhaits s
    where s.statut::text not in ('non_realise', 'annule')
      -- Pas les souhaits de formation / fictifs
      and coalesce(s.fictif, false) = false
      and coalesce(nullif(btrim(s.mission->>'demo_cle'), ''), '') = ''
      and exists (
        select 1
        from public.periodes_d_un_souhait(s.dates_possibles, s.date_souhaitee, s.date_fin) p
        where p.fin >= p_debut and p.debut <= p_fin
      )
  loop
    requis := public.roles_requis_d_un_souhait(r.mission);
    besoin_nm := ('volontaire_non_medical' = any (requis))
              or ('secouriste' = any (requis))
              or coalesce((r.mission->>'besoin_non_medical') in ('true','t','1'), false);
    if restreint and not besoin_nm then
      continue;
    end if;

    lieu := nullif(btrim(coalesce(r.localisation, '')), '');
    act := left(btrim(coalesce(r.description, '')), 80);

    -- Ville de la prise en charge (domicile patient ou institution), pas la base.
    pec_type := coalesce(r.mission->>'pec_type', '');
    if pec_type = 'Domicile du patient' then
      ville := nullif(btrim(coalesce(r.mission->'patient_adresse'->>'localite', '')), '');
    else
      ville := nullif(btrim(coalesce(r.mission->'pec_adresse'->>'localite', '')), '');
    end if;
    if ville is null then
      ville := nullif(btrim(coalesce(r.beneficiaire_adresse->>'localite', '')), '');
    end if;

    brut := r.mission->'categories'->'activites';
    if jsonb_typeof(brut) = 'array' then
      select coalesce(jsonb_agg(to_jsonb(btrim(x))), '[]'::jsonb) into acts
      from jsonb_array_elements_text(brut) x
      where btrim(x) <> '';
    elsif jsonb_typeof(brut) = 'string' and btrim(brut #>> '{}') <> '' then
      acts := jsonb_build_array(btrim(brut #>> '{}'));
    else
      acts := '[]'::jsonb;
    end if;

    for per in
      select p.debut, p.fin
      from public.periodes_d_un_souhait(r.dates_possibles, r.date_souhaitee, r.date_fin) p
      where p.fin >= p_debut and p.debut <= p_fin
    loop
      select * into cov from public.couverture_d_un_souhait(r.id, per.debut, per.fin, r.mission);
      couverts := coalesce(cov.p_couverts, '{}'::text[]);
      requis := coalesce(cov.p_requis, requis);
      resultat := resultat || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'souhait_id', r.id,
        'date_debut', per.debut,
        'date_fin', per.fin,
        'courte_duree', coalesce(r.courte_duree, false),
        'heure_debut', r.heure_depart,
        'heure_fin', r.heure_retour,
        'rdv_base', r.mission->>'rdv_base',
        'lieu', lieu,
        'activite', nullif(act, ''),
        'activites', acts,
        'ville_base', ville, -- historiquement nommé ainsi ; contenu = ville PEC
        'ville_pec', ville,
        'besoin_non_medical', besoin_nm,
        'roles_requis', to_jsonb(requis),
        'roles_couverts', to_jsonb(coalesce(couverts, '{}'::text[])),
        'statut', r.statut::text
      )));
    end loop;
  end loop;

  return resultat;
end $$;

grant execute on function public.calendrier_missions(date, date) to authenticated;

notify pgrst, 'reload schema';
