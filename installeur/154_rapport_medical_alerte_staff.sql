-- Alerte in-app : envoi d’un rapport médical → coordination médicale + informatique

create or replace function public.notification_est_partagee(p_type text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_type, '') in (
    'demande_souhait', 'equipage_incomplet', 'rapport_materiel', 'peremption_stock',
    'stock_bas', 'oxygene_basse', 'entretien_materiel', 'commande_rappel',
    'ticket_plein', 'protocole_detresse', 'helpdesk_nouveau', 'dispo_retiree',
    'echeance_staff', 'rapport_medical_envoye'
  )
$$;

create or replace function public.roles_equipe_notification(p_type text)
returns text[]
language sql
immutable
as $$
  select case p_type
    when 'demande_souhait' then array['recolteur_souhait']
    when 'equipage_incomplet' then array['coord_benevoles','coord_benevoles_adjoint','coord_transport','coord_transport_adjoint']
    when 'rapport_materiel' then array['resp_logistique','resp_logistique_adjoint']
    when 'peremption_stock' then array['resp_logistique','resp_logistique_adjoint']
    when 'stock_bas' then array['resp_logistique','resp_logistique_adjoint']
    when 'oxygene_basse' then array['resp_logistique','resp_logistique_adjoint']
    when 'entretien_materiel' then array['resp_logistique','resp_logistique_adjoint']
    when 'commande_rappel' then array['resp_logistique','resp_logistique_adjoint']
    when 'ticket_plein' then array['tresorier','tresorier_adjoint','president','vice_president']
    when 'protocole_detresse' then array['coord_medical','coord_medical_adjoint','coordinateur_medical']
    when 'helpdesk_nouveau' then array['resp_informatique','resp_informatique_adjoint']
    when 'dispo_retiree' then array['coord_benevoles','coord_benevoles_adjoint']
    when 'echeance_staff' then array['coord_benevoles','coord_benevoles_adjoint']
    when 'rapport_medical_envoye' then array[
      'coord_medical','coord_medical_adjoint','coordinateur_medical',
      'resp_informatique','resp_informatique_adjoint'
    ]
    else null
  end
$$;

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
      and p.id is distinct from p_expediteur
      and public.pref_notification(p.fiche, 'rapport_medical_envoye')
      and (
        p.role::text = 'admin'
        or coalesce(p.fiche->'roles_asbl' ?| roles, false)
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

comment on function public.notifier_rapport_medical_envoye is
  'Notification in-app (sans le rapport) vers coordination médicale + informatique après envoi e-mail.';
