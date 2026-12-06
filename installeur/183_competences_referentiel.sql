-- Référentiel configurable des compétences (catégories, libellés, n° visa/badge).

create table if not exists public.competences_referentiel (
  id uuid primary key default gen_random_uuid(),
  cle text not null unique,
  categorie text not null,
  libelle text not null,
  besoin_numero boolean not null default false,
  label_numero text not null default '',
  detection text not null,
  valeur text not null default '',
  champ_numero text not null default '',
  champ_validite text not null default '',
  ordre integer not null default 0,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint competences_referentiel_detection_chk
    check (detection in ('qualification','champ_rempli','permis','selection','specialisation'))
);

create index if not exists competences_referentiel_ordre_idx
  on public.competences_referentiel (ordre, libelle);

alter table public.competences_referentiel enable row level security;

drop policy if exists competences_referentiel_select on public.competences_referentiel;
create policy competences_referentiel_select on public.competences_referentiel
  for select to authenticated using (true);

drop policy if exists competences_referentiel_write on public.competences_referentiel;
create policy competences_referentiel_write on public.competences_referentiel
  for all to authenticated
  using (public.peut_gerer_fiches() or public.peut_gerer_app())
  with check (public.peut_gerer_fiches() or public.peut_gerer_app());

grant select on public.competences_referentiel to authenticated;
grant insert, update, delete on public.competences_referentiel to authenticated;

insert into public.competences_referentiel
  (cle, categorie, libelle, besoin_numero, label_numero, detection, valeur, champ_numero, champ_validite, ordre, actif)
values
  ('ambulancier', 'Secourisme', 'ATNUP', true, 'visa', 'qualification', 'ambulancier', 'ambulancier.visa_atnup', 'ambulancier.atnup_validite', 10, true),
  ('amu', 'Secourisme', 'AMU', true, '', 'champ_rempli', '', 'ambulancier.badge_112', 'ambulancier.badge_112_validite', 20, true),
  ('secouriste', 'Secourisme', 'Secouriste', false, '', 'qualification', 'secouriste', '', '', 30, true),
  ('infirmier', 'Secourisme', 'Infirmiers', true, 'visa', 'qualification', 'infirmier', 'infirmier.visa', 'infirmier.visa_validite', 40, true),
  ('medecin', 'Soins', 'Médecin', false, '', 'qualification', 'medecin', '', '', 50, true),
  ('kine', 'Soins', 'Kiné', false, '', 'qualification', 'kine', '', '', 60, true),
  ('psychologue', 'Soins', 'Psychologue', false, '', 'qualification', 'psychologue', '', '', 70, true),
  ('chauffeur', 'Permis', 'Chauffeur', false, '', 'qualification', 'chauffeur', '', '', 80, true),
  ('permis_b', 'Permis', 'Permis voiture', false, '', 'permis', 'B', '', '', 90, true),
  ('permis_c', 'Permis', 'Permis poids lourd', false, '', 'permis', 'C', '', '', 100, true),
  ('permis_e', 'Permis', 'Permis remorque', false, '', 'permis', 'E', '', '', 110, true),
  ('selection_medicale', 'Permis', 'Sélection médicale', false, '', 'selection', '', '', 'permis.selection_validite', 120, true)
on conflict (cle) do nothing;
