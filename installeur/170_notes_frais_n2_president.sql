-- ════════════════════════════════════════════════════════════════════════════
--  Validation N+2 des notes de frais : réservée au président (pas à toute
--  la trésorerie). L’encodage pour autrui ne court-circuite jamais cette étape.
--  Idempotent. Après 169_defraiements_encoder_autrui_droit.sql.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.est_president_notes()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with me as (select role::text as role, fiche from public.profiles where id = auth.uid())
  select coalesce((
    select role in ('admin', 'president')
        or coalesce(fiche->'roles_asbl' ? 'president', false)
    from me
  ), false);
$$;

comment on function public.est_president_notes() is
  'Président (rôle compte ou rôles ASBL) — et admin technique. Seul autorisé pour le N+2 notes de frais.';

grant execute on function public.est_president_notes() to authenticated;

create or replace function public.peut_valider_note_n2(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and p_user is distinct from auth.uid()
     and public.est_president_notes();
$$;

comment on function public.peut_valider_note_n2(uuid) is
  'N+2 = président uniquement. La trésorerie ne peut pas court-circuiter cette validation.';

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
    raise exception 'Validation N+2 réservée au président.';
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
    autorise_fonction = coalesce(nullif(a->>'fonction', ''), 'Président (N+2)'),
    valide_par = (a->>'id')::uuid,
    valide_at = now()
  where id = p_id
  returning * into n;
  return n;
end $$;

comment on function public.valider_note_frais_n2(uuid) is
  'Validation N+2 par le président. Obligatoire avant paiement, y compris si la note a été encodée pour autrui.';

notify pgrst, 'reload schema';
