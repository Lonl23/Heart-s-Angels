-- Formation : au « Recommencer », effacer tout le DAR de ce compte (pas seulement individuel=true).

create or replace function public.recommencer_mission_demo(p_souhait uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.est_souhait_demo(p_souhait) then
    return json_build_object('ok', false, 'error', 'pas une mission de formation');
  end if;
  if not (public.suis_affecte(p_souhait) or public.is_staff()) then
    return json_build_object('ok', false, 'error', 'non autorisé');
  end if;
  if auth.uid() is null then
    return json_build_object('ok', false, 'error', 'non authentifié');
  end if;

  delete from public.formation_sessions
   where user_id = auth.uid() and souhait_id = p_souhait;

  delete from public.souhait_dar_cibles
   where souhait_id = p_souhait
     and auteur_id = auth.uid();

  delete from public.souhait_dar
   where souhait_id = p_souhait
     and auteur_id = auth.uid();

  update public.souhait_medicaments
     set prises = '{}'::jsonb
   where souhait_id = p_souhait;

  delete from public.souhait_contacts_extra
   where souhait_id = p_souhait
     and auteur_id = auth.uid()
     and coalesce(individuel, false);

  return json_build_object('ok', true, 'statut', 'pret');
end $$;

comment on function public.recommencer_mission_demo(uuid) is
  'Remet à zéro session formation, DAR du compte, prises médicaments partagées, contacts individuels.';

notify pgrst, 'reload schema';
