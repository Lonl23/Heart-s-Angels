-- Ambulance démo Ford Transit (même schéma carrosserie que 2-BNZ-474), plaque 1ABC123.
-- Pour la formation : évite d’utiliser le mulet réel et ses dégâts résiduels.

insert into public.plaques_vehicules (
  plaque, libelle, actif, schema_carrosserie, transporte_patients,
  marque, modele, documents, carrosserie, notes
)
select
  '1-ABC-123',
  'Ambulance démo',
  true,
  'ford_transit_l2h2',
  true,
  'Ford',
  'Transit L2H2',
  '{}'::jsonb,
  jsonb_build_object('marks', '[]'::jsonb),
  'Véhicule fictif pour formation / tests — même plan carrosserie que 2-BNZ-474.'
where not exists (
  select 1 from public.plaques_vehicules
  where upper(replace(plaque, '-', '')) = '1ABC123'
);

update public.plaques_vehicules
set
  libelle = 'Ambulance démo',
  actif = true,
  schema_carrosserie = 'ford_transit_l2h2',
  transporte_patients = true,
  marque = coalesce(nullif(marque, ''), 'Ford'),
  modele = coalesce(nullif(modele, ''), 'Transit L2H2'),
  notes = coalesce(notes, 'Véhicule fictif pour formation / tests — même plan carrosserie que 2-BNZ-474.')
where upper(replace(plaque, '-', '')) = '1ABC123';

-- Brancher le souhait formation Camille sur cette plaque démo.
update public.souhaits s
set mission = jsonb_set(
  coalesce(s.mission, '{}'::jsonb),
  '{vecteurs}',
  (
    select coalesce(jsonb_agg(
      case
        when coalesce(v->>'plaque', '') = '' or upper(replace(v->>'plaque', '-', '')) in ('2BNZ474')
          then v
            || jsonb_build_object(
              'plaque', '1-ABC-123',
              'nom', coalesce(nullif(v->>'nom', ''), 'Ambulance démo'),
              'type_transport', coalesce(nullif(v->>'type_transport', ''), 'Ambulance'),
              'roles_requis', case
                when jsonb_typeof(v->'roles_requis') = 'array' and jsonb_array_length(v->'roles_requis') > 0
                  then v->'roles_requis'
                else '["ambulancier","infirmier"]'::jsonb
              end
            )
        else v
      end
    ), '[]'::jsonb)
    from jsonb_array_elements(coalesce(s.mission->'vecteurs', '[]'::jsonb)) v
  ),
  true
)
where coalesce(s.fictif, false)
  and coalesce(s.mission->>'demo_cle', '') = 'formation_detresse';
