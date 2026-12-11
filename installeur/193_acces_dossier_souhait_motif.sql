-- ════════════════════════════════════════════════════════════════════════════
--  Accès dossiers souhaits : libre pour récolteur + coord. transport (+ adjoints).
--  Autre staff : motif obligatoire (présidence prévenue). Formation : sans motif.
--  Idempotent. Après 192_modes_emploi_upload.sql / 133_acces_preparation_motif.sql.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.demander_acces_preparation_souhait(p_motif text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  qui text;
  motif text := trim(coalesce(p_motif, ''));
  n int;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'Non authentifié');
  end if;
  if char_length(motif) < 8 then
    return jsonb_build_object('ok', false, 'error', 'Indiquez un motif (au moins 8 caractères).');
  end if;
  if not public.peut_voir_souhaits() then
    return jsonb_build_object('ok', false, 'error', 'Accès au module souhaits requis');
  end if;

  select trim(both from coalesce(prenom, '') || ' ' || coalesce(nom, ''))
    into qui
    from public.profiles where id = uid;
  if qui is null or qui = '' then qui := 'Un compte'; end if;

  n := public.notifier_evenement(
    'acces_preparation_souhait',
    'Accès dossier souhait',
    qui || ' a ouvert un dossier souhait avec le motif : ' || motif,
    '/app/souhaits',
    'haute',
    null,
    uid,
    jsonb_build_object(
      'motif', motif,
      'demandeur_id', uid,
      'sans_dedup', true
    )
  );

  return jsonb_build_object('ok', true, 'notifications', n);
end
$$;

revoke all on function public.demander_acces_preparation_souhait(text) from public, anon;
grant execute on function public.demander_acces_preparation_souhait(text) to authenticated;

comment on function public.demander_acces_preparation_souhait(text) is
  'Staff hors récolteur / coord. transport (+ adjoints) : motif d’accès dossier ; notifie la présidence. Formation = sans motif (côté app).';

notify pgrst, 'reload schema';
