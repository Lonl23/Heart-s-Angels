-- ════════════════════════════════════════════════════════════════════════════
-- Modes d’emploi joints aux invitations (volontaires / partenaires).
-- Configurables depuis IT → Modes d’emploi. Idempotent.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.app_modes_emploi (
  id          uuid primary key default gen_random_uuid(),
  audience    text not null
              check (audience in ('volontaire_medical', 'volontaire_non_medical', 'partenaire')),
  fichier     text not null,
  libelle     text not null,
  actif       boolean not null default true,
  ordre       int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles(id) on delete set null,
  constraint app_modes_emploi_fichier_chk check (fichier ~ '^[A-Za-z0-9._\-]+\.pdf$'),
  constraint app_modes_emploi_audience_fichier unique (audience, fichier)
);

comment on table public.app_modes_emploi is
  'PDF /guides/ à proposer dans le mail d’invitation selon le type d’accès.';

comment on column public.app_modes_emploi.audience is
  'volontaire_medical | volontaire_non_medical | partenaire';

comment on column public.app_modes_emploi.fichier is
  'Nom de fichier sous /guides/ (ex. Mode-emploi-volontaire-medical.pdf).';

insert into public.app_modes_emploi (audience, fichier, libelle, actif, ordre) values
  ('volontaire_medical', 'Mode-emploi-volontaire-medical.pdf', 'Mode d’emploi volontaire médical', true, 10),
  ('volontaire_non_medical', 'Mode-emploi-volontaire-non-medical.pdf', 'Mode d’emploi volontaire non médical', true, 10)
on conflict (audience, fichier) do nothing;

alter table public.app_modes_emploi enable row level security;

drop policy if exists app_modes_emploi_select on public.app_modes_emploi;
create policy app_modes_emploi_select on public.app_modes_emploi
  for select to authenticated
  using (true);

drop policy if exists app_modes_emploi_write on public.app_modes_emploi;
create policy app_modes_emploi_write on public.app_modes_emploi
  for all to authenticated
  using (public.peut_gerer_app())
  with check (public.peut_gerer_app());

grant select on public.app_modes_emploi to authenticated;
grant insert, update, delete on public.app_modes_emploi to authenticated, service_role;

create or replace function public.trg_app_modes_emploi_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end
$$;

drop trigger if exists trg_app_modes_emploi_touch on public.app_modes_emploi;
create trigger trg_app_modes_emploi_touch
  before update on public.app_modes_emploi
  for each row execute function public.trg_app_modes_emploi_touch();

insert into public.app_modules_maintenance (module_key, actif)
values ('modes_emploi', true)
on conflict (module_key) do nothing;
