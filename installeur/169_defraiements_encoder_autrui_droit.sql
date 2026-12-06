-- ════════════════════════════════════════════════════════════════════════════
--  Droit « encoder des défraiements pour autrui » : réglable par l’informatique
--  (fiche volontaire), plus trésorerie via est_tresorier_notes().
--  Idempotent. Après 168_notes_frais_encoder_autrui.sql.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.profiles
  add column if not exists peut_encoder_defraiements_autrui boolean not null default false;

comment on column public.profiles.peut_encoder_defraiements_autrui is
  'true = peut créer/modifier une note de frais pour un autre volontaire (réglé par IT).';

-- Les volontaires ne peuvent pas s’auto-accorder ce droit.
revoke update (peut_encoder_defraiements_autrui) on table public.profiles from authenticated;

-- Yves, Carine, Ludovic : déjà prévus (demande Ludovic).
update public.profiles
set peut_encoder_defraiements_autrui = true
where id in (
  'f66320ba-40ec-4175-bf5f-2249c65e4056'::uuid, -- Yves Jourdain
  'c65277a7-305b-43e5-8e7f-5f8f60088899'::uuid, -- Carine Carlier
  '2630edce-7503-424d-80aa-d5c140b7aca1'::uuid  -- Ludovic Whenham
);

create or replace function public.peut_encoder_notes_autrui()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select public.est_tresorier_notes()
        or coalesce(p.peut_encoder_defraiements_autrui, false)
    from public.profiles p
    where p.id = auth.uid() and coalesce(p.actif, true)
  ), false);
$$;

comment on function public.peut_encoder_notes_autrui() is
  'Trésorerie, ou profils marqués peut_encoder_defraiements_autrui (réglé par l’informatique).';

grant execute on function public.peut_encoder_notes_autrui() to authenticated;

create or replace function public.definir_encoder_defraiements_autrui(p_user uuid, p_acces boolean)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return json_build_object('ok', false, 'error', 'Non authentifié.');
  end if;
  if not public.peut_regler_acces_beta() then
    return json_build_object('ok', false, 'error', 'Réservé à l’informatique / présidence.');
  end if;
  if p_user is null then
    return json_build_object('ok', false, 'error', 'Utilisateur manquant.');
  end if;
  update public.profiles
  set peut_encoder_defraiements_autrui = coalesce(p_acces, false)
  where id = p_user;
  if not found then
    return json_build_object('ok', false, 'error', 'Profil introuvable.');
  end if;
  return json_build_object('ok', true, 'peut_encoder_defraiements_autrui', coalesce(p_acces, false));
end;
$$;

revoke all on function public.definir_encoder_defraiements_autrui(uuid, boolean) from public;
grant execute on function public.definir_encoder_defraiements_autrui(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
