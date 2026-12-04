-- Maintenance du site officiel (app.heartsangels.be), pilotable depuis la bêta.
-- actif=true → prod ouverte ; actif=false → prod en maintenance (bêta inchangée).

insert into public.app_modules_maintenance (module_key, actif, message)
values (
  'site_prod',
  true,
  'L’application officielle Heart’s Angels est en maintenance. Merci de réessayer plus tard. Si vous disposez d’un accès à la version bêta, vous pouvez l’utiliser en attendant.'
)
on conflict (module_key) do nothing;

create or replace function public.site_prod_ouvert()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select actif from public.app_modules_maintenance where module_key = 'site_prod'),
    true
  );
$$;

revoke all on function public.site_prod_ouvert() from public;
grant execute on function public.site_prod_ouvert() to anon, authenticated;

comment on function public.site_prod_ouvert is
  'true si app.heartsangels.be est ouvert ; false = maintenance (lisible sans session).';

notify pgrst, 'reload schema';
