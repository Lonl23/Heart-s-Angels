-- Alertes RH : ne plus empiler un unread non lu chaque jour pour la même échéance.
-- - sélection perso : ref = profil, creneau = date d’échéance, dédup 7 j
-- - sélection staff : ref stable, dédup 7 j
-- - fiches incomplètes : ref stable, dédup ~1 j ; ignore « compte à configurer » si auth existe
-- Nettoyage : garder la plus récente non lue par (destinataire, type, titre)

create or replace function public.notifier_digest_notifications()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.souhaits;
  lignes text;
  n int := 0;
  p record;
begin
  n := n + public.notifier_rappels_mission('matin');

  for s in
    select so.*
    from public.souhaits so
    where coalesce(so.fictif, false) = false
      and coalesce(so.mission->>'demo_cle', '') = ''
      and so.statut::text in ('nouveau', 'en_attente', 'pret', 'en_cours')
      and public.souhait_croise_plage(so, current_date, current_date + 3)
      and (
        not exists (
          select 1 from public.souhait_personnel sp
          where sp.souhait_id = so.id and coalesce(sp.publie, true)
        )
        or exists (
          select 1
          from jsonb_array_elements(coalesce(so.mission->'vecteurs', '[]'::jsonb)) v
          where not exists (
            select 1 from public.souhait_personnel sp
            where sp.souhait_id = so.id
              and coalesce(sp.publie, true)
              and sp.vecteur_id = v->>'id'
          )
        )
      )
  loop
    perform public.notifier_evenement(
      'equipage_incomplet',
      'Équipage incomplet',
      trim(both ' · ' from coalesce(s.beneficiaire_prenom, 'Souhait')
        || ' · ' || public.fmt_dates_souhait(s)
        || coalesce(' · ' || nullif(s.localisation, ''), '')),
      '/app/souhaits/' || s.id::text,
      'haute',
      null,
      s.id,
      jsonb_build_object('souhait_id', s.id, 'dedup_minutes', 1200)
    );
    n := n + 1;
  end loop;

  for p in
    select pr.id, pr.prenom, pr.nom, public.fiche_date_selection(pr.fiche) as echeance
    from public.profiles pr
    where coalesce(pr.actif, true)
      and pr.role::text is distinct from 'partenaire'
      and public.fiche_date_selection(pr.fiche) is not null
      and public.fiche_date_selection(pr.fiche) <= current_date + 30
  loop
    perform public.notifier_evenement(
      'echeance_perso',
      case when p.echeance < current_date then 'Sélection médicale périmée' else 'Sélection médicale bientôt à échéance' end,
      'Valide jusqu’au ' || to_char(p.echeance, 'DD/MM/YYYY') || '.',
      '/app/profil',
      case when p.echeance < current_date then 'haute' else 'normale' end,
      array[p.id],
      p.id,
      jsonb_build_object(
        'echeance', p.echeance,
        'creneau', 'selection:' || to_char(p.echeance, 'YYYY-MM-DD'),
        'dedup_minutes', 7 * 24 * 60
      )
    );
  end loop;

  select string_agg(
    trim(coalesce(pr.prenom, '') || ' ' || coalesce(pr.nom, ''))
      || ' · ' || to_char(public.fiche_date_selection(pr.fiche), 'DD/MM/YYYY'),
    E'\n' order by public.fiche_date_selection(pr.fiche)
  ) into lignes
  from public.profiles pr
  where coalesce(pr.actif, true)
    and pr.role::text is distinct from 'partenaire'
    and public.fiche_date_selection(pr.fiche) is not null
    and public.fiche_date_selection(pr.fiche) <= current_date + 30;
  if lignes is not null then
    perform public.notifier_evenement(
      'echeance_staff',
      'Sélections médicales à échéance',
      lignes,
      '/app/volontaires',
      'normale',
      null,
      md5('ha:echeance_staff:selection')::uuid,
      jsonb_build_object('creneau', 'selection', 'dedup_minutes', 7 * 24 * 60)
    );
  end if;

  select string_agg(c.nom || ' · ' || coalesce(u.pression_bar, 0)::text || ' bar', E'\n' order by u.pression_bar, c.nom)
    into lignes
  from public.stock_unites u
  join public.stock_catalogue c on c.id = u.catalogue_id
  where u.etat = 'dispo' and c.mode = 'oxygene' and coalesce(u.pression_bar, 0) <= 50;
  if lignes is not null then
    perform public.notifier_evenement(
      'oxygene_basse',
      'Oxygène bas',
      lignes,
      '/app/stock',
      'haute',
      null,
      md5('ha:oxygene_basse')::uuid,
      jsonb_build_object('creneau', 'o2', 'dedup_minutes', 23 * 60)
    );
  end if;

  select string_agg(
    c.nom || coalesce(' · ' || nullif(u.numero_serie, ''), '') || ' · ' || to_char(e.date_prochain, 'DD/MM/YYYY'),
    E'\n' order by e.date_prochain, c.nom
  ) into lignes
  from public.stock_unites u
  join public.stock_catalogue c on c.id = u.catalogue_id
  join lateral (
    select date_prochain
    from public.stock_unite_entretiens
    where unite_id = u.id
    order by date_fait desc, created_at desc
    limit 1
  ) e on true
  where u.etat = 'dispo'
    and e.date_prochain is not null
    and e.date_prochain <= current_date + 30
    and (c.nature = 'materiel' or (c.nature is null and c.mode in ('durable', 'oxygene')));
  if lignes is not null then
    perform public.notifier_evenement(
      'entretien_materiel',
      'Entretien de matériel',
      lignes,
      '/app/stock',
      'haute',
      null,
      md5('ha:entretien_materiel')::uuid,
      jsonb_build_object('creneau', 'entretien', 'dedup_minutes', 23 * 60)
    );
  end if;

  select string_agg(
    c.nom || coalesce(' · ' || f.nom, '') || coalesce(' · rappel ' || to_char(cmd.date_rappel, 'DD/MM/YYYY'), ''),
    E'\n' order by cmd.date_rappel nulls first, c.nom
  ) into lignes
  from public.stock_commandes cmd
  join public.stock_catalogue c on c.id = cmd.catalogue_id
  left join public.stock_fournisseurs f on f.id = cmd.fournisseur_id
  where cmd.statut in ('a_commander', 'commandee')
    and (cmd.date_rappel is null or cmd.date_rappel <= current_date + 7);
  if lignes is not null then
    perform public.notifier_evenement(
      'commande_rappel',
      'Commande à relancer',
      lignes,
      '/app/stock',
      'normale',
      null,
      md5('ha:commande_rappel')::uuid,
      jsonb_build_object('creneau', 'commandes', 'dedup_minutes', 23 * 60)
    );
  end if;

  delete from public.notification_jetons where expire < now() - interval '2 days';
  delete from public.notifications
   where dans_appli = false
     and created_at < now() - interval '3 days';
  return json_build_object('ok', true, 'passes', n);
end
$$;

-- Fiches incomplètes : dédup + ne plus signaler « compte à configurer » si auth.users existe.
create or replace function public.notifier_alertes_rh_quotidiennes()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jour date := (timezone('Europe/Brussels', now()))::date;
  annee int := extract(year from v_jour)::int;
  jours int;
  n_cot int := 0;
  n_doc int := 0;
  n_inc int := 0;
  r record;
  lignes text;
  nb_inc int;
begin
  -- Cotisations (inchangé vs 179)
  foreach jours in array array[30, 15, 7, 1]
  loop
    if v_jour <> make_date(annee, 12, 31) - (jours - 1) then
      continue;
    end if;
    for r in
      select p.id
      from public.profiles p
      where coalesce(p.actif, true)
        and p.role::text is distinct from 'partenaire'
        and coalesce(p.fiche->>'compte_a_configurer', '') <> 'true'
        and coalesce(p.fiche->'appartenance'->>'statut', '') not in ('suspendu', 'exclu', 'inactif')
        and (
          coalesce(p.fiche->'appartenance'->>'statut', '') = 'effectif'
          or public.fiche_cotisation_en_ordre(p.fiche, annee)
        )
        and not public.fiche_cotisation_en_ordre(p.fiche, annee + 1)
    loop
      n_cot := n_cot + public.notifier_evenement(
        'echeance_cotisation',
        'Cotisation à renouveler',
        format(
          'Votre cotisation AG %s n’est pas encore en ordre. Elle est à renouveler avant le 31/12/%s (dans %s jours).',
          annee + 1, annee, jours
        ),
        '/app/profil',
        case when jours <= 7 then 'haute' else 'normale' end,
        array[r.id],
        r.id,
        jsonb_build_object('creneau', (annee + 1)::text || ':' || jours::text, 'dedup_minutes', 24 * 60)
      );
    end loop;
  end loop;

  for r in
    select d.profile_id,
           bool_or(d.echeance < v_jour) as perime,
           string_agg(
             d.libelle || ' : '
               || case when d.echeance < v_jour then 'périmé depuis le ' else 'valide jusqu’au ' end
               || to_char(d.echeance, 'DD/MM/YYYY'),
             E'\n' order by d.echeance, d.libelle
           ) as lignes
    from public.documents_a_echeance(v_jour, 30) d
    group by d.profile_id
  loop
    n_doc := n_doc + public.notifier_evenement(
      'echeance_perso',
      case when r.perime then 'Document périmé' else 'Document bientôt à échéance' end,
      r.lignes,
      '/app/profil',
      case when r.perime then 'haute' else 'normale' end,
      array[r.profile_id],
      r.profile_id,
      jsonb_build_object('creneau', 'documents', 'dedup_minutes', 7 * 24 * 60)
    );
  end loop;

  select string_agg(
    d.nom || ' · ' || d.libelle || ' · ' || to_char(d.echeance, 'DD/MM/YYYY'),
    E'\n' order by d.echeance, d.nom, d.libelle
  ) into lignes
  from public.documents_a_echeance(v_jour, 30) d;
  if lignes is not null then
    n_doc := n_doc + public.notifier_evenement(
      'echeance_staff',
      'Documents à échéance (ATNUP, badge 112, visa)',
      lignes,
      '/app/volontaires',
      'normale',
      null,
      md5('ha:echeance_staff:documents')::uuid,
      jsonb_build_object('creneau', 'documents', 'dedup_minutes', 7 * 24 * 60)
    );
  end if;

  -- Nettoyage ponctuel : compte_a_configurer si le compte auth existe.
  update public.profiles p
  set fiche = coalesce(p.fiche, '{}'::jsonb) - 'compte_a_configurer',
      updated_at = now()
  from auth.users u
  where u.id = p.id
    and coalesce(p.fiche->>'compte_a_configurer', '') in ('true', 't');

  with inc as (
    select
      coalesce(nullif(btrim(concat_ws(' ', p.prenom, p.nom)), ''), 'Volontaire') as nom,
      array_remove(array[
        case when coalesce(p.fiche->>'compte_a_configurer', '') = 'true'
              and not exists (select 1 from auth.users u where u.id = p.id)
             then 'compte à configurer' end,
        case when nullif(btrim(coalesce(p.telephone, p.fiche->>'telephone', '')), '') is null
             then 'téléphone' end,
        case when nullif(btrim(coalesce(p.fiche->>'adresse', '')), '') is null
              and nullif(btrim(coalesce(p.fiche->'adresse_detail'->>'rue', '')), '') is null
             then 'adresse' end,
        case when nullif(btrim(coalesce(p.fiche->>'date_naissance', '')), '') is null
             then 'date de naissance' end
      ], null) as manques
    from public.profiles p
    where coalesce(p.actif, true)
      and p.role::text is distinct from 'partenaire'
  ),
  num as (
    select i.nom, i.manques, row_number() over (order by i.nom) as rn
    from inc i
    where cardinality(i.manques) > 0
  )
  select count(*),
         string_agg(num.nom || ' (' || array_to_string(num.manques, ', ') || ')', E'\n' order by num.nom)
           filter (where num.rn <= 10)
    into nb_inc, lignes
  from num;
  if coalesce(nb_inc, 0) > 0 then
    if nb_inc > 10 then
      lignes := lignes || E'\n… et ' || (nb_inc - 10)::text || ' autre(s).';
    end if;
    n_inc := public.notifier_evenement(
      'fiche_incomplete',
      format('%s fiche(s) volontaire incomplète(s)', nb_inc),
      lignes,
      '/app/volontaires',
      'normale',
      null,
      md5('ha:fiche_incomplete')::uuid,
      jsonb_build_object('creneau', 'fiches', 'dedup_minutes', 23 * 60)
    );
  end if;

  return json_build_object('ok', true, 'cotisation', n_cot, 'documents', n_doc, 'fiches_incompletes', n_inc);
end
$$;

-- Marquer comme lues les alertes doublons déjà empilées (garde la plus récente).
with ranked as (
  select id,
         row_number() over (
           partition by destinataire_id, type, titre
           order by created_at desc
         ) as rn
  from public.notifications
  where lu = false
    and type in ('echeance_staff', 'echeance_perso', 'fiche_incomplete', 'oxygene_basse', 'entretien_materiel', 'commande_rappel')
)
update public.notifications n
set lu = true, lu_a = now()
from ranked r
where n.id = r.id and r.rn > 1;

grant execute on function public.notifier_digest_notifications() to service_role;
grant execute on function public.notifier_alertes_rh_quotidiennes() to service_role;

notify pgrst, 'reload schema';
