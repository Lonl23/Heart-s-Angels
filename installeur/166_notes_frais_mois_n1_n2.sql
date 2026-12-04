-- ════════════════════════════════════════════════════════════════════════════
-- Notes de frais : mois en cours uniquement (pas d’avance),
-- soumission collective à partir du 1er du mois suivant,
-- validation N+1 puis N+2 (coordinateurs → N+2 directement).
-- Idempotent. Après 165_calendrier_ville_pec_sans_formation.sql.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.periode_note_est_future(p_mois int, p_annee int)
returns boolean
language sql
stable
as $$
  select make_date(p_annee, p_mois, 1) > date_trunc('month', current_date)::date;
$$;

create or replace function public.peut_soumettre_note_periode(p_mois int, p_annee int)
returns boolean
language sql
stable
as $$
  -- Validation de l’ensemble seulement à partir du 1er du mois suivant la période.
  select current_date >= (make_date(p_annee, p_mois, 1) + interval '1 month')::date;
$$;

create or replace function public.est_coordinateur_notes(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select p.role::text = 'coordinateur'
        or coalesce(p.fiche->'roles_asbl' ?| array[
             'coord_medical', 'coord_medical_adjoint', 'coordinateur_medical',
             'coord_benevoles', 'coord_benevoles_adjoint',
             'coord_transport', 'coord_transport_adjoint',
             'resp_logistique', 'resp_logistique_adjoint',
             'resp_informatique', 'resp_informatique_adjoint'
           ], false)
    from public.profiles p
    where p.id = p_user
  ), false);
$$;

create or replace function public.peut_valider_note_n1(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and p_user is distinct from auth.uid()
     and not public.est_coordinateur_notes(p_user)
     and (
       public.est_tresorier_notes()
       or exists (
         select 1 from public.superieurs_disponibilite(p_user) s
         where s.superieur_id = auth.uid() and s.rang = 1
       )
     );
$$;

create or replace function public.peut_valider_note_n2(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and p_user is distinct from auth.uid()
     and (
       public.est_tresorier_notes()
       or exists (
         select 1 from public.superieurs_disponibilite(p_user) s
         where s.superieur_id = auth.uid() and s.rang = 2
       )
       or (
         public.est_coordinateur_notes(p_user)
         and exists (
           select 1 from public.superieurs_disponibilite(p_user) s
           where s.superieur_id = auth.uid() and s.rang in (1, 2)
         )
       )
     );
$$;

-- Empêche l’encodage d’une période future (insert / update de période).
create or replace function public.trg_notes_frais_pas_avenir()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.periode_note_est_future(new.periode_mois, new.periode_annee) then
    raise exception 'Impossible d’encoder un défraiement à l’avance. Uniquement le mois en cours (ou un mois passé).';
  end if;
  return new;
end $$;

drop trigger if exists notes_frais_pas_avenir on public.notes_frais;
create trigger notes_frais_pas_avenir
  before insert or update of periode_mois, periode_annee
  on public.notes_frais
  for each row execute function public.trg_notes_frais_pas_avenir();

create or replace function public.soumettre_note_frais(p_id uuid)
returns public.notes_frais
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.notes_frais;
  a jsonb;
  nb int;
begin
  select * into n from public.notes_frais where id = p_id for update;
  if n.id is null then raise exception 'Note introuvable.'; end if;
  if n.user_id <> auth.uid() then
    raise exception 'Seul le volontaire concerné peut valider sa demande. Cette validation vaut signature.';
  end if;
  if n.statut::text not in ('en_attente', 'refuse') then
    raise exception 'Cette note n’est plus un brouillon.';
  end if;
  if public.periode_note_est_future(n.periode_mois, n.periode_annee) then
    raise exception 'Impossible de soumettre une période future.';
  end if;
  if not public.peut_soumettre_note_periode(n.periode_mois, n.periode_annee) then
    raise exception 'Vous pourrez valider l’ensemble de vos défraiements à partir du 1er du mois suivant.';
  end if;
  if coalesce(btrim(n.iban), '') = '' then
    raise exception 'Indiquez un IBAN avant de soumettre.';
  end if;
  nb := coalesce(jsonb_array_length(n.lignes_forfait), 0) + coalesce(jsonb_array_length(n.lignes_km), 0);
  if nb < 1 then
    raise exception 'Ajoutez au moins un jour ou un trajet avant de soumettre.';
  end if;
  a := public.tampon_acteur_note();
  if n.communication_base is null then
    n.communication_base := public.attribuer_communication_note();
    n.communication := public.fmt_communication_structuree(n.communication_base);
  end if;
  update public.notes_frais set
    statut = 'soumise',
    communication = n.communication,
    communication_base = n.communication_base,
    demande_par = (a->>'id')::uuid,
    demande_at = now(),
    demande_nom = a->>'nom',
    demande_fonction = a->>'fonction',
    verifie_par = null, verifie_at = null, verifie_nom = null, verifie_fonction = null,
    autorise_par = null, autorise_at = null, autorise_nom = null, autorise_fonction = null,
    virement_par = null, virement_at = null, virement_nom = null, virement_fonction = null,
    motif_refus = null,
    refuse_par = null, refuse_at = null, refuse_nom = null
  where id = p_id
  returning * into n;
  return n;
end $$;

-- N+1 (ou trésorerie) : soumise → approuve_n1. Pas pour les notes de coordinateurs.
create or replace function public.valider_note_frais_n1(p_id uuid)
returns public.notes_frais
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.notes_frais;
  a jsonb;
begin
  select * into n from public.notes_frais where id = p_id for update;
  if n.id is null then raise exception 'Note introuvable.'; end if;
  if public.est_coordinateur_notes(n.user_id) then
    raise exception 'Les notes des coordinateurs sont validées directement par le N+2.';
  end if;
  if not public.peut_valider_note_n1(n.user_id) then
    raise exception 'Validation N+1 réservée au supérieur hiérarchique (ou trésorerie).';
  end if;
  if n.statut::text not in ('soumise', 'verifiee') then
    raise exception 'La demande doit d’abord être soumise par le volontaire.';
  end if;
  a := public.tampon_acteur_note();
  update public.notes_frais set
    statut = 'approuve_n1',
    verifie_par = (a->>'id')::uuid,
    verifie_at = now(),
    verifie_nom = a->>'nom',
    verifie_fonction = coalesce(a->>'fonction', 'N+1'),
    valide_par = (a->>'id')::uuid,
    valide_at = now()
  where id = p_id
  returning * into n;
  return n;
end $$;

-- N+2 : approuve_n1 → approuve_n2 ; pour coordinateurs : soumise → approuve_n2.
create or replace function public.valider_note_frais_n2(p_id uuid)
returns public.notes_frais
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.notes_frais;
  a jsonb;
  coord boolean;
begin
  select * into n from public.notes_frais where id = p_id for update;
  if n.id is null then raise exception 'Note introuvable.'; end if;
  if not public.peut_valider_note_n2(n.user_id) then
    raise exception 'Validation N+2 réservée au N+2 (ou trésorerie / présidence).';
  end if;
  coord := public.est_coordinateur_notes(n.user_id);
  if coord then
    if n.statut::text not in ('soumise', 'verifiee') then
      raise exception 'La demande du coordinateur doit être soumise.';
    end if;
  else
    if n.statut::text <> 'approuve_n1' then
      raise exception 'La demande doit d’abord être validée par le N+1.';
    end if;
  end if;
  a := public.tampon_acteur_note();
  update public.notes_frais set
    statut = 'approuve_n2',
    autorise_par = (a->>'id')::uuid,
    autorise_at = now(),
    autorise_nom = a->>'nom',
    autorise_fonction = coalesce(a->>'fonction', 'N+2'),
    valide_par = (a->>'id')::uuid,
    valide_at = now()
  where id = p_id
  returning * into n;
  return n;
end $$;

-- Compat : anciennes actions trésorerie → nouveau circuit N+1 / N+2.
create or replace function public.verifier_note_frais(p_id uuid)
returns public.notes_frais
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.valider_note_frais_n1(p_id);
end $$;

create or replace function public.autoriser_note_frais(p_id uuid)
returns public.notes_frais
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.valider_note_frais_n2(p_id);
end $$;

create or replace function public.virer_note_frais(p_id uuid)
returns public.notes_frais
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.notes_frais;
  a jsonb;
begin
  if not public.est_tresorier_notes() then
    raise exception 'Le virement est réservé à la trésorerie / présidence.';
  end if;
  select * into n from public.notes_frais where id = p_id for update;
  if n.id is null then raise exception 'Note introuvable.'; end if;
  if n.statut::text <> 'approuve_n2' then
    raise exception 'Le paiement nécessite la validation N+2.';
  end if;
  a := public.tampon_acteur_note();
  update public.notes_frais set
    statut = 'paye',
    virement_par = (a->>'id')::uuid,
    virement_at = now(),
    virement_nom = a->>'nom',
    virement_fonction = a->>'fonction',
    paye_at = now()
  where id = p_id
  returning * into n;
  return n;
end $$;

comment on function public.soumettre_note_frais(uuid) is
  'Le volontaire valide l’ensemble de sa note mensuelle à partir du 1er du mois suivant.';
comment on function public.valider_note_frais_n1(uuid) is
  'Validation N+1 (organigramme). Sautée pour les coordinateurs.';
comment on function public.valider_note_frais_n2(uuid) is
  'Validation N+2. Pour un coordinateur, unique validation hiérarchique avant paiement.';

grant execute on function public.periode_note_est_future(int, int) to authenticated;
grant execute on function public.peut_soumettre_note_periode(int, int) to authenticated;
grant execute on function public.est_coordinateur_notes(uuid) to authenticated;
grant execute on function public.peut_valider_note_n1(uuid) to authenticated;
grant execute on function public.peut_valider_note_n2(uuid) to authenticated;
grant execute on function public.valider_note_frais_n1(uuid) to authenticated;
grant execute on function public.valider_note_frais_n2(uuid) to authenticated;
grant execute on function public.soumettre_note_frais(uuid) to authenticated;
grant execute on function public.verifier_note_frais(uuid) to authenticated;
grant execute on function public.autoriser_note_frais(uuid) to authenticated;
grant execute on function public.virer_note_frais(uuid) to authenticated;
