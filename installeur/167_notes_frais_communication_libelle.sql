-- ════════════════════════════════════════════════════════════════════════════
-- Communication de virement : « défraiements NOM Prénom - mois année »
-- (plus de communication structurée OGM belge).
-- Idempotent. Après 166_notes_frais_mois_n1_n2.sql.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.libelle_mois_fr(p_mois int)
returns text
language sql
immutable
as $$
  select case p_mois
    when 1 then 'janvier' when 2 then 'février' when 3 then 'mars'
    when 4 then 'avril' when 5 then 'mai' when 6 then 'juin'
    when 7 then 'juillet' when 8 then 'août' when 9 then 'septembre'
    when 10 then 'octobre' when 11 then 'novembre' when 12 then 'décembre'
    else ''
  end;
$$;

create or replace function public.libelle_communication_note(
  p_user uuid,
  p_mois int,
  p_annee int
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p public.profiles%rowtype;
  qui text;
  periode text;
begin
  select * into p from public.profiles where id = p_user;
  qui := nullif(btrim(coalesce(p.nom, '') || ' ' || coalesce(p.prenom, '')), '');
  if qui is null then
    qui := coalesce(nullif(btrim(p.email), ''), 'Volontaire');
  end if;
  periode := trim(both from public.libelle_mois_fr(p_mois) || ' ' || p_annee::text);
  return 'défraiements ' || qui || ' - ' || periode;
end $$;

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
  n.communication := public.libelle_communication_note(n.user_id, n.periode_mois, n.periode_annee);
  update public.notes_frais set
    statut = 'soumise',
    communication = n.communication,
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

-- Recalcule le libellé pour les notes déjà soumises (plus d’OGM).
update public.notes_frais n
set communication = public.libelle_communication_note(n.user_id, n.periode_mois, n.periode_annee)
where n.communication is not null
   or n.statut::text in ('soumise', 'verifiee', 'approuve_n1', 'approuve_n2', 'paye', 'refuse');

comment on column public.notes_frais.communication is
  'Libellé de virement : défraiements NOM Prénom - mois année.';
comment on function public.libelle_communication_note(uuid, int, int) is
  'Communication bancaire lisible (plus d’OGM +++…+++).';

grant execute on function public.libelle_mois_fr(int) to authenticated;
grant execute on function public.libelle_communication_note(uuid, int, int) to authenticated;
grant execute on function public.soumettre_note_frais(uuid) to authenticated;
