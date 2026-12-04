-- Notif in-app : l’informatique (et admin) reçoit aussi l’alerte s’il est l’expéditeur.

create or replace function public.notifier_rapport_medical_envoye(
  p_souhait uuid,
  p_expediteur uuid,
  p_destinataire_prenom text,
  p_destinataire_nom text,
  p_destinataire_email text
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.souhaits;
  exp_prenom text;
  exp_nom text;
  destinataire text;
  message text;
  n int;
  roles text[] := array[
    'coord_medical','coord_medical_adjoint','coordinateur_medical',
    'resp_informatique','resp_informatique_adjoint'
  ];
  dest uuid;
  nid uuid;
  ids uuid[] := '{}';
begin
  if p_souhait is null then
    return json_build_object('ok', false, 'error', 'souhait manquant');
  end if;
  select * into s from public.souhaits where id = p_souhait;
  if not found then
    return json_build_object('ok', false, 'error', 'souhait introuvable');
  end if;

  select prenom, nom into exp_prenom, exp_nom
  from public.profiles where id = p_expediteur;

  destinataire := trim(both from concat_ws(' ', nullif(trim(p_destinataire_prenom), ''), nullif(trim(p_destinataire_nom), '')));
  if destinataire = '' then destinataire := 'Destinataire'; end if;

  message := format(
    '%s a envoyé le rapport médical à %s <%s> — souhait %s.',
    coalesce(nullif(trim(concat_ws(' ', exp_prenom, exp_nom)), ''), 'Un compte'),
    destinataire,
    coalesce(nullif(trim(p_destinataire_email), ''), 'sans e-mail'),
    coalesce(nullif(trim(concat_ws(' ', s.beneficiaire_prenom, s.beneficiaire_nom)), ''), 'sans nom')
  );

  n := 0;
  for dest in
    select p.id
    from public.profiles p
    where coalesce(p.actif, true)
      and p.role::text is distinct from 'partenaire'
      and public.pref_notification(p.fiche, 'rapport_medical_envoye')
      and (
        p.role::text = 'admin'
        or coalesce(p.fiche->'roles_asbl' ?| roles, false)
      )
      and (
        p.id is distinct from p_expediteur
        or coalesce(p.fiche->'roles_asbl' ?| array['resp_informatique','resp_informatique_adjoint'], false)
        or p.role::text = 'admin'
      )
  loop
    insert into public.notifications(destinataire_id, type, titre, message, lien, priorite, ref_id, payload)
    values (
      dest,
      'rapport_medical_envoye',
      'Rapport médical envoyé',
      message,
      '/app/souhaits/' || p_souhait::text,
      'normale',
      p_souhait,
      jsonb_build_object(
        'expediteur_id', p_expediteur,
        'destinataire_email', p_destinataire_email,
        'destinataire_prenom', p_destinataire_prenom,
        'destinataire_nom', p_destinataire_nom
      )
    )
    returning id into nid;
    ids := ids || nid;
    n := n + 1;
  end loop;

  if cardinality(ids) > 0 then
    perform public._declencher_push(ids);
  end if;

  return json_build_object('ok', true, 'envoyes', n);
end
$$;

grant execute on function public.notifier_rapport_medical_envoye(uuid, uuid, text, text, text)
  to authenticated, service_role;
