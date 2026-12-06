-- ════════════════════════════════════════════════════════════════════════════
--  Notifications : événements étendus.
--
--  Diffusion à tout le personnel (comme souhait_agenda, jamais « partagées ») :
--    souhait_pret_staff, mission_demarree, mission_terminee,
--    actualite_publiee, evenement_interne_publie
--  Alertes d’équipe partagées (rôles ASBL, « Traitée » pour toute l’équipe) :
--    stup_administre, carrosserie_degat, commande_vetement_nouvelle,
--    helpdesk_priorite_haute, nouvelle_adhesion, fiche_incomplete
--  Personnelles (p_cibles) :
--    commande_vetement_dispo, echeance_cotisation, helpdesk_assigne,
--    note_frais_a_valider, note_frais_validee, note_frais_refusee
--
--  Idempotent. Après 178_paiement_bancontact_vetements.sql.
--  Le digest 106 (notifier_digest_notifications) n’est pas modifié : les
--  alertes RH quotidiennes vivent dans notifier_alertes_rh_quotidiennes().
-- ════════════════════════════════════════════════════════════════════════════

-- ── Helpers ─────────────────────────────────────────────────────────────────
create or replace function public._nom_profil(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    nullif(btrim(concat_ws(' ', p.prenom, p.nom)), ''),
    'Un volontaire'
  )
  from public.profiles p
  where p.id = p_id
$$;

revoke all on function public._nom_profil(uuid) from public, anon, authenticated;

-- Profils actifs (hors partenaires) ayant un rôle de compte ou un rôle ASBL donné.
create or replace function public._profils_avec_roles(p_roles_compte text[], p_roles_asbl text[])
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(p.id), '{}'::uuid[])
  from public.profiles p
  where coalesce(p.actif, true)
    and p.role::text is distinct from 'partenaire'
    and (
      p.role::text = any (coalesce(p_roles_compte, '{}'::text[]))
      or coalesce(p.fiche->'roles_asbl' ?| coalesce(p_roles_asbl, '{}'::text[]), false)
    )
$$;

revoke all on function public._profils_avec_roles(text[], text[]) from public, anon, authenticated;

create or replace function public.fiche_date_cle(p_fiche jsonb, p_chemin text[])
returns date
language plpgsql
stable
as $$
begin
  return nullif(btrim(p_fiche #>> p_chemin), '')::date;
exception when others then
  return null;
end
$$;

create or replace function public.fiche_cotisation_en_ordre(p_fiche jsonb, p_annee int)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from jsonb_array_elements(
      case when jsonb_typeof(p_fiche->'cotisations') = 'array'
           then p_fiche->'cotisations'
           else '[]'::jsonb end
    ) c
    where (c->>'annee') = p_annee::text
      and (c->>'en_ordre') = 'true'
  )
$$;

-- Total d’usages de stupéfiants : bloc `mission.stupefiants` ou mission complète.
-- Une ligne compte `qte_utilisee` si elle est renseignée, sinon ses `usages`.
create or replace function public.count_usages_stup(p jsonb)
returns int
language sql
immutable
as $$
  select coalesce(sum(
    case
      when (l->>'qte_utilisee') ~ '^[0-9]+(\.[0-9]+)?$'
        then floor((l->>'qte_utilisee')::numeric)::int
      when jsonb_typeof(l->'usages') = 'array'
        then jsonb_array_length(l->'usages')
      else 0
    end
  ), 0)::int
  from jsonb_array_elements(
    case
      when p is null then '[]'::jsonb
      when jsonb_typeof(p->'lignes') = 'array' then p->'lignes'
      when jsonb_typeof(p->'stupefiants'->'lignes') = 'array' then p->'stupefiants'->'lignes'
      else '[]'::jsonb
    end
  ) l
$$;

grant execute on function public.count_usages_stup(jsonb) to authenticated, service_role;

-- ── Types partagés (équipe) ─────────────────────────────────────────────────
-- Les diffusions « tout le personnel » n’y figurent volontairement pas.
create or replace function public.notification_est_partagee(p_type text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_type, '') in (
    'demande_souhait', 'equipage_incomplet', 'rapport_materiel', 'peremption_stock',
    'stock_bas', 'oxygene_basse', 'entretien_materiel', 'commande_rappel',
    'ticket_plein', 'protocole_detresse', 'helpdesk_nouveau', 'dispo_retiree',
    'echeance_staff', 'rapport_medical_envoye',
    'stup_administre', 'carrosserie_degat', 'commande_vetement_nouvelle',
    'helpdesk_priorite_haute', 'nouvelle_adhesion', 'fiche_incomplete'
  )
$$;

-- ── Rôles ASBL par type d’alerte d’équipe ───────────────────────────────────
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
    when 'acces_preparation_souhait' then array['president','vice_president']
    when 'souhait_pret_photographe' then array['photographe']
    when 'stup_administre' then array['coord_medical','coord_medical_adjoint','coordinateur_medical']
    when 'carrosserie_degat' then array['resp_logistique','resp_logistique_adjoint','coord_transport','coord_transport_adjoint']
    when 'commande_vetement_nouvelle' then array['resp_logistique','resp_logistique_adjoint','president','vice_president']
    when 'helpdesk_priorite_haute' then array['resp_informatique','resp_informatique_adjoint']
    when 'nouvelle_adhesion' then array['coord_benevoles','coord_benevoles_adjoint']
    when 'fiche_incomplete' then array['coord_benevoles','coord_benevoles_adjoint']
    else null
  end
$$;

-- ── Destinataires : ajout des diffusions « tout le personnel » ──────────────
create or replace function public.destinataires_notification(p_type text, p_cibles uuid[] default null)
returns table (id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  roles text[];
  partage boolean;
begin
  partage := public.notification_est_partagee(p_type);
  roles := public.roles_equipe_notification(p_type);
  return query
  select p.id
  from public.profiles p
  where coalesce(p.actif, true)
    and p.role::text is distinct from 'partenaire'
    and public.pref_notification(p.fiche, p_type)
    and (
      case
        when p_cibles is not null and not partage then p.id = any (p_cibles)
        when roles is not null then
          p.role::text = 'admin'
          or coalesce(p.fiche->'roles_asbl' ?| roles, false)
        when p_type in (
          'souhait_agenda', 'souhait_pret_staff', 'mission_demarree', 'mission_terminee',
          'actualite_publiee', 'evenement_interne_publie'
        ) then true
        else false
      end
    )
    and (not partage or p.id is distinct from auth.uid());
end
$$;

-- ── Souhaits : prêt / mission démarrée / mission terminée ───────────────────
create or replace function public.trg_souhait_statut_notif()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  typ text;
  titre text;
  minutes int;
  benef text;
begin
  if new.statut is not distinct from old.statut then return new; end if;
  if coalesce(new.fictif, false) then return new; end if;
  if coalesce(new.mission->>'demo_cle', '') <> '' then return new; end if;

  case new.statut::text
    when 'pret' then
      typ := 'souhait_pret_staff';
      titre := 'Souhait prêt à réaliser';
      minutes := 120;
    when 'en_cours' then
      typ := 'mission_demarree';
      titre := 'Mission démarrée';
      minutes := 720;
    when 'terminee_terrain', 'realise' then
      typ := 'mission_terminee';
      titre := 'Mission terminée';
      minutes := 7 * 24 * 60;
    else
      return new;
  end case;

  benef := coalesce(
    nullif(btrim(concat_ws(' ', new.beneficiaire_prenom, new.beneficiaire_nom)), ''),
    'Bénéficiaire'
  );

  begin
    perform public.notifier_evenement(
      typ,
      titre,
      benef || ' · ' || public.fmt_dates_souhait(new),
      '/app/souhaits/' || new.id::text,
      'normale',
      null,
      new.id,
      jsonb_build_object('souhait_id', new.id, 'creneau', new.statut::text, 'dedup_minutes', minutes)
    );
  exception when others then
    raise warning 'trg_souhait_statut_notif: %', sqlerrm;
  end;
  return new;
end
$$;

drop trigger if exists trg_souhait_statut_notif on public.souhaits;
create trigger trg_souhait_statut_notif
  after update of statut on public.souhaits
  for each row execute function public.trg_souhait_statut_notif();

-- ── Stupéfiants administrés en mission ──────────────────────────────────────
create or replace function public.trg_souhait_stup_notif()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  avant int;
  apres int;
  prods text;
  benef text;
begin
  if coalesce(new.fictif, false) then return new; end if;
  if coalesce(new.mission->>'demo_cle', '') <> '' then return new; end if;

  avant := public.count_usages_stup(old.mission->'stupefiants');
  apres := public.count_usages_stup(new.mission->'stupefiants');
  if apres <= avant then return new; end if;

  select string_agg(distinct nullif(btrim(l->>'produit'), ''), ', ')
    into prods
  from jsonb_array_elements(
    case when jsonb_typeof(new.mission->'stupefiants'->'lignes') = 'array'
         then new.mission->'stupefiants'->'lignes'
         else '[]'::jsonb end
  ) l
  where public.count_usages_stup(jsonb_build_object('lignes', jsonb_build_array(l))) > 0;

  benef := coalesce(
    nullif(btrim(concat_ws(' ', new.beneficiaire_prenom, new.beneficiaire_nom)), ''),
    'Bénéficiaire'
  );

  begin
    perform public.notifier_evenement(
      'stup_administre',
      'Stupéfiant administré',
      format(
        '%s usage(s) enregistré(s) en mission%s · %s · %s.',
        apres,
        coalesce(' (' || prods || ')', ''),
        benef,
        public.fmt_dates_souhait(new)
      ),
      '/app/souhaits/' || new.id::text,
      'haute',
      null,
      new.id,
      jsonb_build_object('souhait_id', new.id, 'creneau', apres::text, 'dedup_minutes', 24 * 60)
    );
  exception when others then
    raise warning 'trg_souhait_stup_notif: %', sqlerrm;
  end;
  return new;
end
$$;

drop trigger if exists trg_souhait_stup_notif on public.souhaits;
create trigger trg_souhait_stup_notif
  after update of mission on public.souhaits
  for each row
  when (old.mission->'stupefiants' is distinct from new.mission->'stupefiants')
  execute function public.trg_souhait_stup_notif();

-- ── Carrosserie : dégât signalé (appelé par l’appli au départ / retour) ─────
create or replace function public.notifier_carrosserie_degat(
  p_souhait uuid,
  p_moment text,
  p_plaque text,
  p_nb int
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.souhaits%rowtype;
  quand text;
  plaque text;
  contexte text := '';
begin
  if auth.uid() is null or not public.is_staff() then return 0; end if;
  if coalesce(p_nb, 0) <= 0 then return 0; end if;

  if p_souhait is not null then
    select * into s from public.souhaits where id = p_souhait;
    if found then
      if coalesce(s.fictif, false) or coalesce(s.mission->>'demo_cle', '') <> '' then
        return 0;
      end if;
      contexte := ' · ' || coalesce(
        nullif(btrim(concat_ws(' ', s.beneficiaire_prenom, s.beneficiaire_nom)), ''),
        'Bénéficiaire'
      ) || ' · ' || public.fmt_dates_souhait(s);
    end if;
  end if;

  quand := case lower(btrim(coalesce(p_moment, '')))
    when 'depart' then 'au départ'
    when 'départ' then 'au départ'
    when 'retour' then 'au retour'
    else 'pendant la mission'
  end;
  plaque := coalesce(nullif(btrim(p_plaque), ''), 'sans plaque');

  return public.notifier_evenement(
    'carrosserie_degat',
    'Dégât carrosserie signalé',
    format(
      '%s dégât(s) signalé(s) %s · véhicule %s%s.',
      p_nb, quand, plaque, contexte
    ),
    case when p_souhait is not null then '/app/souhaits/' || p_souhait::text else '/app/flotte' end,
    'haute',
    null,
    p_souhait,
    jsonb_build_object(
      'souhait_id', p_souhait,
      'plaque', plaque,
      'creneau', lower(btrim(coalesce(p_moment, ''))) || '|' || plaque || '|' || p_nb::text,
      'dedup_minutes', 24 * 60
    )
  );
end
$$;

revoke all on function public.notifier_carrosserie_degat(uuid, text, text, int) from public, anon;
grant execute on function public.notifier_carrosserie_degat(uuid, text, text, int) to authenticated;

-- ── Commandes de vêtements ──────────────────────────────────────────────────
create or replace function public.trg_commande_vetement_nouvelle_notif()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform public.notifier_evenement(
      'commande_vetement_nouvelle',
      'Nouvelle commande de vêtements',
      format(
        '%s · %s%s × %s%s.',
        public._nom_profil(new.profile_id),
        coalesce(nullif(btrim(new.libelle), ''), new.type),
        coalesce(' (' || nullif(btrim(new.taille), '') || ')', ''),
        new.quantite,
        coalesce(' · ' || replace(to_char(new.montant, 'FM9999990.00'), '.', ',') || ' €', '')
      ),
      '/app/rh/commandes-vetements',
      'normale',
      null,
      new.id,
      jsonb_build_object('commande_id', new.id, 'profile_id', new.profile_id)
    );
  exception when others then
    raise warning 'trg_commande_vetement_nouvelle_notif: %', sqlerrm;
  end;
  return new;
end
$$;

drop trigger if exists trg_commande_vetement_nouvelle_notif on public.commandes_vetements;
create trigger trg_commande_vetement_nouvelle_notif
  after insert on public.commandes_vetements
  for each row execute function public.trg_commande_vetement_nouvelle_notif();

-- « Commandée » = disponible pour récupération côté volontaire.
create or replace function public.trg_commande_vetement_dispo_notif()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut = 'commandee' and old.statut is distinct from 'commandee' then
    begin
      perform public.notifier_evenement(
        'commande_vetement_dispo',
        'Commande de vêtements disponible',
        format(
          '%s%s × %s est disponible pour récupération.',
          coalesce(nullif(btrim(new.libelle), ''), new.type),
          coalesce(' (' || nullif(btrim(new.taille), '') || ')', ''),
          new.quantite
        ),
        '/app/profil',
        'normale',
        array[new.profile_id],
        new.id,
        jsonb_build_object('commande_id', new.id, 'sans_dedup', true)
      );
    exception when others then
      raise warning 'trg_commande_vetement_dispo_notif: %', sqlerrm;
    end;
  end if;
  return new;
end
$$;

drop trigger if exists trg_commande_vetement_dispo_notif on public.commandes_vetements;
create trigger trg_commande_vetement_dispo_notif
  after update of statut on public.commandes_vetements
  for each row
  when (old.statut is distinct from new.statut)
  execute function public.trg_commande_vetement_dispo_notif();

-- ── Helpdesk : priorité, assignation ────────────────────────────────────────
alter table public.helpdesk_tickets add column if not exists priorite text not null default 'normale' check (priorite in ('normale','haute'));
alter table public.helpdesk_tickets add column if not exists assigne_a uuid references public.profiles(id) on delete set null;

create index if not exists helpdesk_tickets_assigne_idx
  on public.helpdesk_tickets (assigne_a)
  where assigne_a is not null;

create or replace function public.helpdesk_assigner(p_id uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_num int;
  v_titre text;
  v_type text;
begin
  if not public.peut_gerer_helpdesk() then
    return jsonb_build_object('ok', false, 'error', 'réservé à l’informatique');
  end if;
  select coalesce(groupe_id, id) into v_id from public.helpdesk_tickets where id = p_id;
  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'ticket introuvable');
  end if;
  if p_user is not null and not exists (
    select 1 from public.profiles p
    where p.id = p_user
      and coalesce(p.actif, true)
      and p.role::text is distinct from 'partenaire'
  ) then
    return jsonb_build_object('ok', false, 'error', 'personne introuvable');
  end if;

  update public.helpdesk_tickets
     set assigne_a = p_user
   where id = v_id;

  if p_user is not null and p_user is distinct from auth.uid() then
    select numero, titre, type into v_num, v_titre, v_type
    from public.helpdesk_tickets where id = v_id;
    perform public.notifier_evenement(
      'helpdesk_assigne',
      'Ticket helpdesk assigné',
      format(
        '%s n° %s · %s',
        case when v_type = 'bug' then 'Bug' else 'Suggestion' end,
        v_num,
        left(coalesce(v_titre, ''), 140)
      ),
      '/app/it/helpdesk',
      'normale',
      array[p_user],
      v_id,
      jsonb_build_object('ticket_id', v_id, 'creneau', p_user::text, 'dedup_minutes', 5)
    );
  end if;

  return jsonb_build_object('ok', true);
end
$$;

revoke all on function public.helpdesk_assigner(uuid, uuid) from public, anon;
grant execute on function public.helpdesk_assigner(uuid, uuid) to authenticated;

create or replace function public.helpdesk_set_priorite(p_id uuid, p_priorite text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_avant text;
  v_num int;
  v_titre text;
  v_type text;
begin
  if not public.peut_gerer_helpdesk() then
    return jsonb_build_object('ok', false, 'error', 'réservé à l’informatique');
  end if;
  if p_priorite not in ('normale', 'haute') then
    return jsonb_build_object('ok', false, 'error', 'priorité inconnue');
  end if;
  select coalesce(groupe_id, id) into v_id from public.helpdesk_tickets where id = p_id;
  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'ticket introuvable');
  end if;

  select priorite, numero, titre, type into v_avant, v_num, v_titre, v_type
  from public.helpdesk_tickets where id = v_id;

  update public.helpdesk_tickets
     set priorite = p_priorite
   where id = v_id;

  if p_priorite = 'haute' and v_avant is distinct from 'haute' then
    perform public.notifier_evenement(
      'helpdesk_priorite_haute',
      'Ticket helpdesk prioritaire',
      format(
        '%s n° %s · %s',
        case when v_type = 'bug' then 'Bug' else 'Suggestion' end,
        v_num,
        left(coalesce(v_titre, ''), 140)
      ),
      '/app/it/helpdesk',
      'haute',
      null,
      v_id,
      jsonb_build_object('ticket_id', v_id, 'dedup_minutes', 60)
    );
  end if;

  return jsonb_build_object('ok', true);
end
$$;

revoke all on function public.helpdesk_set_priorite(uuid, text) from public, anon;
grant execute on function public.helpdesk_set_priorite(uuid, text) to authenticated;

-- Définition 129 + priorite, assigne_a, assigne_nom.
create or replace function public.helpdesk_file()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.helpdesk_fermer_expires();
  if not public.peut_gerer_helpdesk() then
    return jsonb_build_object('ok', false, 'error', 'réservé à l’informatique');
  end if;
  return jsonb_build_object(
    'ok', true,
    'bugs_ouverts', (
      select count(*) from public.helpdesk_tickets
      where type = 'bug' and groupe_id is null and statut not in ('resolu', 'ferme')
    ),
    'suggestions_ouvertes', (
      select count(*) from public.helpdesk_tickets
      where type = 'suggestion' and groupe_id is null and statut not in ('resolu', 'ferme')
    ),
    'tickets', coalesce((
      select jsonb_agg(row order by row.created_at desc)
      from (
        select
          t.id,
          t.numero,
          t.type,
          t.titre,
          t.description,
          t.statut,
          t.priorite,
          t.assigne_a,
          nullif(trim(coalesce(asg.prenom, '') || ' ' || coalesce(asg.nom, '')), '') as assigne_nom,
          t.resolu_le,
          t.created_at,
          nullif(trim(coalesce(a.prenom, '') || ' ' || coalesce(a.nom, '')), '') as auteur_nom,
          coalesce(a.email, '') as auteur_email,
          (
            select count(*) from public.helpdesk_tickets c
            where c.groupe_id = t.id
          ) as n_lies,
          coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', c.id,
              'numero', c.numero,
              'titre', c.titre,
              'description', c.description,
              'auteur_nom', nullif(trim(coalesce(pa.prenom, '') || ' ' || coalesce(pa.nom, '')), ''),
              'created_at', c.created_at
            ) order by c.created_at)
            from public.helpdesk_tickets c
            left join public.profiles pa on pa.id = c.auteur_id
            where c.groupe_id = t.id
          ), '[]'::jsonb) as lies,
          coalesce((
            select jsonb_agg(jsonb_build_object(
              'message', m.message,
              'created_at', m.created_at,
              'origine', m.origine,
              'interne', m.interne,
              'auteur_nom', nullif(trim(coalesce(pm.prenom, '') || ' ' || coalesce(pm.nom, '')), '')
            ) order by m.created_at)
            from public.helpdesk_suivi m
            left join public.profiles pm on pm.id = m.auteur_id
            where m.ticket_id = t.id
               or m.ticket_id in (select c.id from public.helpdesk_tickets c where c.groupe_id = t.id)
          ), '[]'::jsonb) as messages,
          coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', pe.id,
              'path', pe.path,
              'nom', pe.nom
            ) order by pe.created_at)
            from public.helpdesk_pieces pe
            where pe.ticket_id = t.id
               or pe.ticket_id in (select c.id from public.helpdesk_tickets c where c.groupe_id = t.id)
          ), '[]'::jsonb) as pieces
        from public.helpdesk_tickets t
        left join public.profiles a on a.id = t.auteur_id
        left join public.profiles asg on asg.id = t.assigne_a
        where t.groupe_id is null
      ) row
    ), '[]'::jsonb)
  );
end
$$;

grant execute on function public.helpdesk_file() to authenticated;

-- ── Notes de frais : validation, refus ──────────────────────────────────────
create or replace function public.trg_note_frais_statut_notif()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  nom text;
  periode text;
  montant text;
  cibles uuid[];
  presidents uuid[];
begin
  if new.statut is not distinct from old.statut then return new; end if;

  nom := public._nom_profil(new.user_id);
  periode := lpad(new.periode_mois::text, 2, '0') || '/' || new.periode_annee::text;
  montant := replace(to_char(coalesce(new.total, 0), 'FM9999990.00'), '.', ',') || ' €';
  presidents := public._profils_avec_roles(array['admin', 'president'], array['president']);

  begin
    case new.statut::text
      when 'soumise' then
        if public.est_coordinateur_notes(new.user_id) then
          cibles := presidents;
        else
          cibles := coalesce(array(
            select s.superieur_id
            from public.superieurs_disponibilite(new.user_id) s
            where s.rang = 1
          ), '{}'::uuid[])
          || public._profils_avec_roles(
               array['tresorier', 'president'],
               array['tresorier', 'tresorier_adjoint', 'president']
             );
        end if;
        cibles := coalesce(array(
          select distinct x from unnest(cibles) x
          where x is not null and x is distinct from new.user_id
        ), '{}'::uuid[]);
        if cardinality(cibles) > 0 then
          perform public.notifier_evenement(
            'note_frais_a_valider',
            'Note de frais à valider',
            format('%s · %s · %s', nom, periode, montant),
            '/app/defraiements',
            'normale',
            cibles,
            new.id,
            jsonb_build_object('note_id', new.id, 'creneau', 'soumise', 'sans_dedup', true)
          );
        end if;

      when 'approuve_n1' then
        cibles := coalesce(array(
          select x from unnest(presidents) x where x is distinct from new.user_id
        ), '{}'::uuid[]);
        if cardinality(cibles) > 0 then
          perform public.notifier_evenement(
            'note_frais_a_valider',
            'Note de frais à valider (N+2)',
            format('%s · %s · %s · validée par le N+1', nom, periode, montant),
            '/app/defraiements',
            'normale',
            cibles,
            new.id,
            jsonb_build_object('note_id', new.id, 'creneau', 'approuve_n1', 'sans_dedup', true)
          );
        end if;

      when 'approuve_n2' then
        perform public.notifier_evenement(
          'note_frais_validee',
          'Note de frais validée',
          format('Votre note de %s (%s) a été validée.', periode, montant),
          '/app/defraiements',
          'normale',
          array[new.user_id],
          new.id,
          jsonb_build_object('note_id', new.id, 'sans_dedup', true)
        );

      when 'refuse' then
        perform public.notifier_evenement(
          'note_frais_refusee',
          'Note de frais refusée',
          format(
            'Votre note de %s a été refusée%s',
            periode,
            coalesce(' · Motif : ' || nullif(btrim(new.motif_refus), ''), '.')
          ),
          '/app/defraiements',
          'haute',
          array[new.user_id],
          new.id,
          jsonb_build_object('note_id', new.id, 'sans_dedup', true)
        );

      else
        null;
    end case;
  exception when others then
    raise warning 'trg_note_frais_statut_notif: %', sqlerrm;
  end;
  return new;
end
$$;

drop trigger if exists trg_note_frais_statut_notif on public.notes_frais;
create trigger trg_note_frais_statut_notif
  after update of statut on public.notes_frais
  for each row execute function public.trg_note_frais_statut_notif();

-- ── Nouvelle adhésion : volontaire créé sans compte ─────────────────────────
create or replace function public.creer_volontaire_sans_compte(
  p_prenom text,
  p_nom text,
  p_role text,
  p_telephone text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_role public.role_utilisateur;
  v_type text;
  v_tel text;
begin
  if not public.peut_gerer_fiches() then
    return json_build_object('ok', false, 'error', 'Droits insuffisants.');
  end if;
  if btrim(coalesce(p_prenom, '')) = '' or btrim(coalesce(p_nom, '')) = '' then
    return json_build_object('ok', false, 'error', 'Prénom et nom requis.');
  end if;

  if p_role = 'volontaire_medical' then
    v_role := 'volontaire_medical';
    v_type := 'medical';
  else
    v_role := 'volontaire_non_medical';
    v_type := 'non_medical';
  end if;

  v_tel := nullif(btrim(coalesce(p_telephone, '')), '');
  v_id := gen_random_uuid();

  insert into public.profiles (id, email, prenom, nom, telephone, role, actif, fiche)
  values (
    v_id,
    null,
    btrim(p_prenom),
    btrim(p_nom),
    v_tel,
    v_role,
    true,
    jsonb_strip_nulls(jsonb_build_object(
      'compte_a_configurer', true,
      'type_benevole', v_type,
      'qualifications', '[]'::jsonb,
      'roles_asbl', '[]'::jsonb,
      'telephone', v_tel
    ))
  );

  begin
    perform public.notifier_evenement(
      'nouvelle_adhesion',
      'Nouvelle adhésion',
      format(
        '%s a rejoint les volontaires (%s, compte à configurer).',
        btrim(p_prenom) || ' ' || btrim(p_nom),
        case when v_type = 'medical' then 'médical' else 'non médical' end
      ),
      '/app/volontaires',
      'normale',
      null,
      v_id,
      jsonb_build_object('profile_id', v_id, 'sans_dedup', true)
    );
  exception when others then
    raise warning 'creer_volontaire_sans_compte (notification): %', sqlerrm;
  end;

  return json_build_object('ok', true, 'id', v_id);
end $$;

grant execute on function public.creer_volontaire_sans_compte(text, text, text, text) to authenticated;

-- ── Actualités et événements internes ───────────────────────────────────────
create or replace function public.trg_actualite_publiee_notif()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.statut is distinct from 'publie' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.statut is not distinct from new.statut then return new; end if;
  end if;
  begin
    perform public.notifier_evenement(
      'actualite_publiee',
      'Nouvelle actualité',
      left(coalesce(nullif(btrim(new.titre), ''), 'Actualité') || coalesce(' — ' || nullif(btrim(new.chapo), ''), ''), 180),
      '/app/actualites/' || new.id::text,
      'normale',
      null,
      new.id,
      jsonb_build_object('actualite_id', new.id)
    );
  exception when others then
    raise warning 'trg_actualite_publiee_notif: %', sqlerrm;
  end;
  return new;
end
$$;

drop trigger if exists trg_actualite_publiee_notif on public.actualites;
create trigger trg_actualite_publiee_notif
  after insert or update of statut on public.actualites
  for each row execute function public.trg_actualite_publiee_notif();

create or replace function public.trg_evenement_interne_notif()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  quand text;
begin
  quand := to_char(new.date_debut, 'DD/MM/YYYY');
  if new.date_fin is not null and new.date_fin <> new.date_debut then
    quand := quand || ' → ' || to_char(new.date_fin, 'DD/MM/YYYY');
  end if;
  begin
    perform public.notifier_evenement(
      'evenement_interne_publie',
      'Nouvel événement',
      left(coalesce(nullif(btrim(new.titre), ''), 'Événement') || ' · ' || quand, 180),
      '/app/evenements/' || new.id::text,
      'normale',
      null,
      new.id,
      jsonb_build_object('evenement_id', new.id)
    );
  exception when others then
    raise warning 'trg_evenement_interne_notif: %', sqlerrm;
  end;
  return new;
end
$$;

drop trigger if exists trg_evenement_interne_notif on public.evenements_internes;
create trigger trg_evenement_interne_notif
  after insert on public.evenements_internes
  for each row execute function public.trg_evenement_interne_notif();

-- ── Alertes RH quotidiennes (additif : le digest 106 reste inchangé) ────────
-- Documents hors sélection médicale (déjà couverte par le digest) : ATNUP,
-- badge 112, visa infirmier.
create or replace function public.documents_a_echeance(p_jour date, p_jours int default 30)
returns table (profile_id uuid, nom text, libelle text, echeance date)
language sql
stable
security definer
set search_path = public
as $$
  select p.id,
         coalesce(nullif(btrim(concat_ws(' ', p.prenom, p.nom)), ''), 'Volontaire'),
         d.libelle,
         d.echeance
  from public.profiles p
  cross join lateral (values
    ('ATNUP', public.fiche_date_cle(p.fiche, array['ambulancier', 'atnup_validite'])),
    ('Badge 112', public.fiche_date_cle(p.fiche, array['ambulancier', 'badge_112_validite'])),
    ('Visa infirmier', public.fiche_date_cle(p.fiche, array['infirmier', 'visa_validite']))
  ) as d(libelle, echeance)
  where coalesce(p.actif, true)
    and p.role::text is distinct from 'partenaire'
    and d.echeance is not null
    and d.echeance <= p_jour + coalesce(p_jours, 30)
$$;

revoke all on function public.documents_a_echeance(date, int) from public, anon, authenticated;

create or replace function public.notifier_alertes_rh_quotidiennes()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jour date := (now() at time zone 'Europe/Brussels')::date;
  annee int := extract(year from (now() at time zone 'Europe/Brussels'))::int;
  jours int;
  r record;
  lignes text;
  n_cot int := 0;
  n_doc int := 0;
  n_inc int := 0;
  nb_inc int;
begin
  -- Cotisation AG de l’année suivante : rappel à J-30 et J-7 avant le 1er janvier.
  jours := make_date(annee + 1, 1, 1) - v_jour;
  if jours in (7, 30) then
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
  end if;

  -- Documents professionnels à échéance (≤ 30 jours) : un message par volontaire.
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
      jsonb_build_object('creneau', 'documents', 'dedup_minutes', 23 * 60)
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
      jsonb_build_object('creneau', v_jour::text, 'dedup_minutes', 23 * 60)
    );
  end if;

  -- Fiches incomplètes : un résumé par jour pour la coordination bénévoles.
  with inc as (
    select
      coalesce(nullif(btrim(concat_ws(' ', p.prenom, p.nom)), ''), 'Volontaire') as nom,
      array_remove(array[
        case when coalesce(p.fiche->>'compte_a_configurer', '') = 'true'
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
      null,
      jsonb_build_object('jour', v_jour)
    );
  end if;

  return json_build_object('ok', true, 'cotisation', n_cot, 'documents', n_doc, 'fiches_incompletes', n_inc);
end
$$;

revoke all on function public.notifier_alertes_rh_quotidiennes() from public, anon, authenticated;
grant execute on function public.notifier_alertes_rh_quotidiennes() to service_role;

do $$
begin
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'ha-alertes-rh';
exception when others then
  null;
end $$;

do $$
begin
  perform cron.schedule('ha-alertes-rh', '40 6 * * *', $c$select public.notifier_alertes_rh_quotidiennes()$c$);
exception when others then
  raise notice 'cron ha-alertes-rh non planifié: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
