-- « Sans accès » / compte_a_configurer ne doit pas rester sur les profils
-- qui ont déjà un compte auth (connexion app).

update profiles p
set fiche = coalesce(p.fiche, '{}'::jsonb) - 'compte_a_configurer',
    updated_at = now()
from auth.users u
where u.id = p.id
  and coalesce(p.fiche->>'compte_a_configurer', '') in ('true', 't');
