-- Adresses e-mail pour l’alerte « rapport médical envoyé »
-- (profiles.email, sinon auth.users.email). Pas d’exclusion de l’expéditeur :
-- l’informatique doit toujours pouvoir tracer l’envoi.

create or replace function public.emails_alerte_rapport_medical()
returns table (id uuid, email text, prenom text, nom text)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  roles text[] := array[
    'coord_medical','coord_medical_adjoint','coordinateur_medical',
    'resp_informatique','resp_informatique_adjoint'
  ];
begin
  return query
  select
    p.id,
    lower(trim(coalesce(nullif(trim(p.email), ''), nullif(trim(u.email), ''), ''))) as email,
    p.prenom,
    p.nom
  from public.profiles p
  left join auth.users u on u.id = p.id
  where coalesce(p.actif, true)
    and p.role::text is distinct from 'partenaire'
    and (
      p.role::text = 'admin'
      or coalesce(p.fiche->'roles_asbl' ?| roles, false)
    )
    and coalesce(nullif(trim(p.email), ''), nullif(trim(u.email), ''), '') like '%@%';
end
$$;

revoke all on function public.emails_alerte_rapport_medical() from public, anon, authenticated;
grant execute on function public.emails_alerte_rapport_medical() to service_role;

comment on function public.emails_alerte_rapport_medical is
  'Destinataires e-mail (coord. médicale + informatique) pour l’alerte d’envoi de rapport médical.';

-- (complété) notifier : l’informatique reçoit aussi la notif s’il est l’expéditeur
-- Voir migration distante notif_rapport_medical_inclure_expediteur_it
