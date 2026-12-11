-- ════════════════════════════════════════════════════════════════════════════
-- Sécurité — retours audits Manus + Claude (10 déc. 2026)
-- 1) Trigger protege_role garanti en install
-- 2) UPDATE profiles : plus « tout staff peut tout modifier »
-- 3) Bucket avatars : écriture limitée à son dossier uid/
-- Idempotent.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Garde-fou rôle / rôles ASBL ───────────────────────────────────────────
create or replace function public.protege_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  type_b text;
  bascule_volontaire boolean;
begin
  if coalesce(current_setting('app.role_guard_off', true), '') = 'on' then
    return NEW;
  end if;

  type_b := coalesce(NEW.fiche->>'type_benevole', '');
  bascule_volontaire :=
    OLD.role::text in ('volontaire_medical', 'volontaire_non_medical')
    and NEW.role::text in ('volontaire_medical', 'volontaire_non_medical')
    and OLD.role is distinct from NEW.role
    and (
      (NEW.role::text = 'volontaire_medical' and type_b = 'medical')
      or (NEW.role::text = 'volontaire_non_medical' and type_b = 'non_medical')
    )
    and public.peut_gerer_fiches();

  if (coalesce(NEW.fiche->'roles_asbl', '[]'::jsonb)
        is distinct from coalesce(OLD.fiche->'roles_asbl', '[]'::jsonb))
     or (NEW.role is distinct from OLD.role and not bascule_volontaire)
  then
    if not public.is_admin() then
      raise exception 'Seul un administrateur peut modifier le rôle ou les rôles ASBL.';
    end if;
  end if;
  return NEW;
end
$$;

drop trigger if exists trg_protege_role on public.profiles;
create trigger trg_protege_role
  before update on public.profiles
  for each row execute function public.protege_role();

-- ── 2. RLS profiles UPDATE resserrée ────────────────────────────────────────
-- Avant : (id = auth.uid() OR is_staff()) → tout volontaire pouvait updater
-- n’importe quelle fiche. Désormais : soi, admin, ou gestion RH des fiches.
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (
    id = auth.uid()
    or public.is_admin()
    or public.peut_gerer_fiches()
  )
  with check (
    id = auth.uid()
    or public.is_admin()
    or public.peut_gerer_fiches()
  );

-- ── 3. Avatars : pas d’écriture libre sur le bucket ─────────────────────────
-- Lecture publique OK (photos volontaires). Insert/update/delete = son uid/.
drop policy if exists avatars_insert on storage.objects;
drop policy if exists avatars_update on storage.objects;
drop policy if exists avatars_delete on storage.objects;

-- Ancien format plat « {uid}.jpg » + nouveau « {uid}/photo.ext »
create policy avatars_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (auth.uid())::text
      or name ~ ('^' || replace((auth.uid())::text, '-', '\-') || '\.[A-Za-z0-9]+$')
    )
  );

create policy avatars_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (auth.uid())::text
      or name ~ ('^' || replace((auth.uid())::text, '-', '\-') || '\.[A-Za-z0-9]+$')
    )
  )
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (auth.uid())::text
      or name ~ ('^' || replace((auth.uid())::text, '-', '\-') || '\.[A-Za-z0-9]+$')
    )
  );

create policy avatars_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (auth.uid())::text
      or name ~ ('^' || replace((auth.uid())::text, '-', '\-') || '\.[A-Za-z0-9]+$')
      or public.peut_gerer_fiches()
    )
  );

notify pgrst, 'reload schema';
