-- ════════════════════════════════════════════════════════════════════════════
--  ma_mission : exposer materiel_requis pour la checklist terrain (statuts).
--  Idempotent. Après 172_formation_reset_rapport_medical.sql.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.ma_mission(p_souhait uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.souhaits; sp public.souhait_personnel; m jsonb; v jsonb; vid text;
  pec_adr jsonb; dispos jsonb; n int; crew jsonb; etape text; vstat text;
  appel json; med json; voir_med boolean; extras jsonb; chk_pec jsonb; chk_retour jsonb;
  a_sp boolean; uid uuid := auth.uid();
begin
  select * into sp from public.souhait_personnel where souhait_id = p_souhait and user_id = uid limit 1;
  a_sp := found;
  if not a_sp and not (public.is_staff() and public.est_souhait_demo_ouvert(p_souhait)) then
    return json_build_object('ok', false);
  end if;
  select * into s from public.souhaits where id = p_souhait;
  if not found then return json_build_object('ok', false); end if;
  m := coalesce(s.mission, '{}'::jsonb);
  vid := public.vid_session_terrain(p_souhait, m);
  voir_med := public.session_profil_est_medical(case when a_sp then sp.role_mission else null end);
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e->>'id', 'nom', e->>'nom', 'plaque', e->>'plaque', 'type_transport', e->>'type_transport'
    )), '[]'::jsonb)
    into dispos from jsonb_array_elements(coalesce(m->'vecteurs','[]'::jsonb)) e;
  n := jsonb_array_length(coalesce(dispos, '[]'::jsonb));
  if vid is not null then
    select e into v from jsonb_array_elements(coalesce(m->'vecteurs','[]'::jsonb)) e where e->>'id' = vid limit 1;
  end if;
  if (m->>'pec_type') = 'Domicile du patient' then pec_adr := m->'patient_adresse'; else pec_adr := m->'pec_adresse'; end if;
  etape := public.etape_du_vecteur(m, vid);
  vstat := case when vid is not null then m->'vecteur_statuts'->>vid end;
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', x.user_id, 'prenom', x.prenom, 'role_mission', x.role_mission,
      'statut_base', x.statut_base, 'medical', x.medical) order by x.prenom), '[]'::jsonb)
    into crew from (
      select sp2.user_id, p.prenom, sp2.role_mission,
        coalesce(sp2.statut_base, m->'personnel_statuts'->>sp2.user_id::text) as statut_base,
        public.profil_est_medical(p.role::text, coalesce(p.fiche, '{}'::jsonb), sp2.role_mission) as medical
      from public.souhait_personnel sp2 join public.profiles p on p.id = sp2.user_id
      where sp2.souhait_id = p_souhait and vid is not null and sp2.vecteur_id is not distinct from vid
    ) x;
  appel := public.coordonnees_appel(p_souhait);
  med := public.medecin_equipe_pluri(m);
  extras := coalesce(m->'checklist_extras', '{}'::jsonb);
  chk_pec := coalesce(case when vid is not null then m->'vecteur_checklists'->vid->'pec' end, m->'checklists'->'pec', '{}'::jsonb);
  chk_retour := coalesce(case when vid is not null then m->'vecteur_checklists'->vid->'retour_pec' end, m->'checklists'->'retour_pec', '{}'::jsonb);
  if not voir_med then
    extras := public.checklist_extras_non_medicales(extras);
    chk_pec := '{}'::jsonb;
    chk_retour := public.check_section_non_medicale('retour_pec', chk_retour);
    med := json_build_object('nom', null, 'tel', null);
  end if;
  return json_build_object(
    'ok', true, 'statut', s.statut::text, 'beneficiaire_prenom', s.beneficiaire_prenom,
    'description', s.description, 'date_souhaitee', s.date_souhaitee, 'date_fin', s.date_fin,
    'dates_possibles', coalesce(s.dates_possibles, '[]'::jsonb),
    'role_mission', case when a_sp then sp.role_mission else 'formation' end,
    'statut_base', coalesce(case when a_sp then sp.statut_base end, m->'personnel_statuts'->>uid::text),
    'vecteur_id', vid, 'vecteur', v, 'vecteurs_dispo', case when v is null then dispos else '[]'::jsonb end,
    'etape_terrain', etape, 'vecteur_statut', vstat, 'nb_vecteurs', n,
    'nb_vecteurs_equipes', greatest((select count(distinct spx.vecteur_id) from public.souhait_personnel spx where spx.souhait_id = p_souhait and nullif(spx.vecteur_id, '') is not null), case when vid is not null then 1 else 0 end),
    'equipage_medical', public.vecteur_a_medical(p_souhait, vid), 'equipage', crew,
    'photos', coalesce(m->'terrain_photos'->vid, '{}'::jsonb), 'checklist_extras', extras,
    'materiel_requis', coalesce(m->'materiel_requis', '[]'::jsonb),
    'origine', coalesce(s.origine, 'prive'), 'fictif', coalesce(s.fictif, false), 'demo_cle', m->>'demo_cle',
    'tel_a_appeler', appel->>'tel', 'tel_a_appeler_libelle', appel->>'libelle',
    'medecin_tel', med->>'tel', 'medecin_nom', med->>'nom',
    'base', json_build_object('nom', m->>'base_nom', 'adresse', m->'base_adresse', 'rdv', m->>'rdv_base', 'depart', m->>'depart_base'),
    'pec', json_build_object('type', m->>'pec_type', 'institution', m->>'pec_institution', 'adresse', pec_adr, 'service', m->>'pec_service', 'etage', m->>'pec_etage', 'aile', m->>'pec_aile', 'chambre', m->>'pec_chambre', 'heure', m->>'arrivee_pec', 'depart', m->>'depart_pec', 'precisions', m->>'pec_precisions'),
    'destination', json_build_object('adresse', m->'dest_adresse', 'precisions', m->>'dest_precisions', 'heure', m->>'arrivee_destination'),
    'retour', json_build_object('type', m->>'retour_type', 'heure', m->>'retour_heure', 'precisions', m->>'retour_precisions'),
    'consignes_equipage', m->>'consignes_equipage', 'rapport_observations', m->>'rapport_observations',
    'check_base', coalesce(case when vid is not null then m->'vecteur_checklists'->vid->'base' end, '{}'::jsonb),
    'check_retour_base', coalesce(case when vid is not null then m->'vecteur_checklists'->vid->'retour_base' end, '{}'::jsonb),
    'check_pec', chk_pec, 'check_retour_pec', chk_retour
  );
end $$;

grant execute on function public.ma_mission(uuid) to authenticated;

notify pgrst, 'reload schema';
