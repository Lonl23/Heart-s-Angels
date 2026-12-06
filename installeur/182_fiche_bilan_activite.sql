-- Bilan d’activité fiche : remonte aussi les souhaits archivés
-- (réalisés / non réalisés), sinon la RLS de souhait_personnel les masque.

create or replace function public.ha_fiche_bilan_activite(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_me uuid := auth.uid();
  v_souhaits jsonb;
  v_activites jsonb;
begin
  if v_me is null then
    return jsonb_build_object('ok', false, 'error', 'non authentifié');
  end if;
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'user manquant');
  end if;
  if v_me is distinct from p_user_id and not public.peut_gerer_fiches() then
    return jsonb_build_object('ok', false, 'error', 'accès refusé');
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by coalesce(x.date_realisee, x.date_souhaitee, x.date_fin) desc nulls last), '[]'::jsonb)
  into v_souhaits
  from (
    select
      s.id,
      s.beneficiaire_prenom,
      s.description,
      s.date_souhaitee,
      s.date_fin,
      s.date_realisee,
      s.statut::text as statut,
      s.localisation,
      coalesce(s.fictif, false) as fictif,
      sp.role_mission
    from public.souhait_personnel sp
    join public.souhaits s on s.id = sp.souhait_id
    where sp.user_id = p_user_id
      and coalesce(s.fictif, false) = false
      and s.statut is distinct from 'annule'::statut_souhait
      and s.statut is distinct from 'demande_info_externe'::statut_souhait
  ) x;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.debut desc nulls last), '[]'::jsonb)
  into v_activites
  from (
    select
      a.id,
      a.titre,
      a.type,
      a.lieu,
      a.debut,
      a.fin
    from public.activites_secours_inscrits i
    join public.activites_secours a on a.id = i.activite_id
    where i.user_id = p_user_id
  ) x;

  return jsonb_build_object(
    'ok', true,
    'souhaits', v_souhaits,
    'activites', v_activites
  );
end;
$function$;

revoke all on function public.ha_fiche_bilan_activite(uuid) from public, anon;
grant execute on function public.ha_fiche_bilan_activite(uuid) to authenticated;
