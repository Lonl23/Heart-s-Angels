-- Plein du matin : notif trésorerie même carte/ticket (refacturation éventuelle).
-- Récap mission : consentements visibles.

create or replace function public.notifier_ticket_plein(p_souhait uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.souhaits;
  n int;
begin
  if public.est_souhait_demo(p_souhait) then
    return json_build_object('ok', true, 'demo', true, 'envoyes', 0);
  end if;
  if not public.suis_affecte(p_souhait) then
    return json_build_object('ok', false, 'error', 'non affecté');
  end if;
  select * into s from public.souhaits where id = p_souhait;
  if not found then return json_build_object('ok', false, 'error', 'introuvable'); end if;

  n := public.notifier_evenement(
    'ticket_plein',
    'Plein du matin — refacturation éventuelle',
    coalesce(s.beneficiaire_prenom, 'Mission')
      || ' — plein du matin justifié (carte essence ou ticket). Vérifier une éventuelle refacturation.',
    '/app/souhaits/' || p_souhait::text,
    'normale',
    null,
    p_souhait,
    jsonb_build_object('souhait_id', p_souhait, 'dedup_minutes', 720)
  );

  return json_build_object('ok', true, 'envoyes', n);
end
$$;

comment on function public.notifier_ticket_plein(uuid) is
  'Notifie trésorerie / bureau après justification du plein du matin (carte ou ticket) pour refacturation éventuelle.';

create or replace function public.recap_mission(p_souhait uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.souhaits;
  m jsonb;
  pec jsonb;
  cons jsonb;
  photos jsonb;
  cons_ok boolean;
  photos_niveau text;
  photos_lbl text;
begin
  if not (public.suis_affecte(p_souhait) or public.peut_voir_souhaits() or public.est_partenaire_du_souhait(p_souhait)) then
    return json_build_object('ok', false, 'error', 'non autorisé');
  end if;
  select * into s from public.souhaits where id = p_souhait;
  if not found then return json_build_object('ok', false); end if;
  m := coalesce(s.mission, '{}'::jsonb);
  if (m->>'pec_type') = 'Domicile du patient' then pec := m->'patient_adresse';
  else pec := m->'pec_adresse';
  end if;

  cons := coalesce(m->'rencontre'->'consentement', '{}'::jsonb);
  photos := coalesce(m->'rencontre'->'photos', '{}'::jsonb);
  cons_ok := (
    (coalesce(cons->>'signature', '') <> '' and coalesce(cons->>'accepte', 'true') <> 'false')
    or coalesce(cons->'document_signe'->>'path', '') <> ''
  );
  photos_niveau := nullif(trim(coalesce(photos->>'niveau', m->>'autorisation_photos', '')), '');
  photos_lbl := case lower(coalesce(photos_niveau, ''))
    when 'oui' then 'Oui — images et vidéos autorisées'
    when 'oui_de_dos' then 'Oui, sans le visage visible (de dos)'
    when 'sans_visage' then 'Oui, sans le visage visible (de dos)'
    when 'oui_sauf_presse' then 'Oui — sauf presse'
    when 'refus' then 'Refus de toute image / vidéo'
    when 'non' then 'Refus de toute image / vidéo'
    when '' then 'Non renseigné'
    else coalesce(photos_niveau, 'Non renseigné')
  end;

  return json_build_object(
    'ok', true,
    'description', s.description,
    'dates', json_build_object('debut', s.date_souhaitee, 'fin', s.date_fin),
    'dates_possibles', coalesce(s.dates_possibles, '[]'::jsonb),
    'heure_depart', s.heure_depart,
    'heure_retour', s.heure_retour,
    'base', json_build_object(
      'nom', m->>'base_nom', 'adresse', m->'base_adresse',
      'rdv', m->>'rdv_base', 'depart', m->>'depart_base'
    ),
    'pec', json_build_object(
      'type', m->>'pec_type', 'institution', m->>'pec_institution', 'adresse', pec,
      'service', m->>'pec_service', 'etage', m->>'pec_etage', 'aile', m->>'pec_aile',
      'chambre', m->>'pec_chambre', 'heure', m->>'arrivee_pec', 'depart', m->>'depart_pec',
      'precisions', m->>'pec_precisions'
    ),
    'destination', json_build_object(
      'adresse', m->'dest_adresse', 'precisions', m->>'dest_precisions', 'heure', m->>'arrivee_destination'
    ),
    'activites', coalesce(m->'activites_sur_place', '[]'::jsonb),
    'lieux', coalesce(m->'lieux_annexes', '[]'::jsonb),
    'retour', json_build_object(
      'type', m->>'retour_type', 'heure', m->>'retour_heure', 'precisions', m->>'retour_precisions'
    ),
    'consentements', json_build_object(
      'libre_eclaire_ok', cons_ok,
      'libre_eclaire_detail', case when cons_ok then 'Validé' else 'Non validé' end,
      'autorisation_photos', photos_niveau,
      'photos_libelle', photos_lbl
    )
  );
end
$$;

grant execute on function public.notifier_ticket_plein(uuid) to authenticated;
grant execute on function public.recap_mission(uuid) to authenticated;

notify pgrst, 'reload schema';
