-- Nouvelle ambulance PAJ « Ambulance 1 Solumob » (boîtier 1122126229).
-- Plaque provisoire SOLUMOB-1 : remplacer dès que l’immatriculation réelle est connue.
-- Le hash viewcheck du lien de partage n’est PAS versionné (dépôt public) :
-- le coller sur la fiche Flotte, ou le renseigner hors git dans paj_share_viewcheck.

insert into public.plaques_vehicules (
  plaque, libelle, actif, transporte_patients, notes,
  paj_device_id, paj_device_name
)
select
  'SOLUMOB-1',
  'Ambulance 1 Solumob',
  true,
  true,
  'Plaque provisoire : remplacer par l’immatriculation réelle. Boîtier PAJ Ambulance 1 Solumob. Coller le lien de partage PAJ sur la fiche.',
  1122126229,
  'Ambulance 1 Solumob'
where not exists (
  select 1 from public.plaques_vehicules
  where paj_device_id = 1122126229
     or upper(replace(plaque, '-', '')) = 'SOLUMOB1'
);

update public.plaques_vehicules
set
  libelle = coalesce(nullif(libelle, ''), 'Ambulance 1 Solumob'),
  actif = true,
  transporte_patients = true,
  paj_device_id = coalesce(paj_device_id, 1122126229),
  paj_device_name = coalesce(nullif(paj_device_name, ''), 'Ambulance 1 Solumob'),
  notes = coalesce(
    notes,
    'Plaque provisoire : remplacer par l’immatriculation réelle. Boîtier PAJ Ambulance 1 Solumob. Coller le lien de partage PAJ sur la fiche.'
  )
where paj_device_id = 1122126229
   or upper(replace(plaque, '-', '')) = 'SOLUMOB1';
