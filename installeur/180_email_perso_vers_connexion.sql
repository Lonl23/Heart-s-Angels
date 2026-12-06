-- Copie e-mail perso → e-mail de connexion quand ce dernier est vide.
-- Met aussi à jour ha_yapla_upsert_membre pour les imports futurs.

update profiles
set email = lower(btrim(fiche->>'email_perso')),
    updated_at = now()
where role::text is distinct from 'partenaire'
  and coalesce(nullif(btrim(email),''), null) is null
  and coalesce(nullif(btrim(fiche->>'email_perso'),''), null) is not null;

-- Dans la fonction d'upsert Yapla : à la création, renseigner profiles.email
-- avec l'e-mail perso ; à la mise à jour, le remplir seulement s'il est vide.
-- (corps complet déjà déployé via migration yapla_email_perso_vers_connexion)
