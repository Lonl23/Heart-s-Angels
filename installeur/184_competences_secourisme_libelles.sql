-- Catégorie Secourisme ; compétences ATNUP / AMU / Infirmiers / Secouriste.

update public.competences_referentiel set
  categorie = case cle
    when 'ambulancier' then 'Secourisme'
    when 'amu' then 'Secourisme'
    when 'secouriste' then 'Secourisme'
    when 'infirmier' then 'Secourisme'
    else categorie
  end,
  libelle = case cle
    when 'ambulancier' then 'ATNUP'
    when 'amu' then 'AMU'
    when 'secouriste' then 'Secouriste'
    when 'infirmier' then 'Infirmiers'
    else libelle
  end,
  updated_at = now()
where cle in ('ambulancier', 'amu', 'secouriste', 'infirmier');
