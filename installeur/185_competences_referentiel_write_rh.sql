-- Écriture du référentiel compétences : RH (fiches) ou IT (app).

drop policy if exists competences_referentiel_write on public.competences_referentiel;
create policy competences_referentiel_write on public.competences_referentiel
  for all to authenticated
  using (public.peut_gerer_fiches() or public.peut_gerer_app())
  with check (public.peut_gerer_fiches() or public.peut_gerer_app());
