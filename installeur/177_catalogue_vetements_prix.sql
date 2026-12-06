-- Prix + disponibilité commande sur le catalogue vêtements ;
-- lien des commandes volontaires vers les articles catalogue.

alter table public.stock_catalogue
  add column if not exists prix_unitaire numeric(10,2),
  add column if not exists disponible_commande boolean not null default false;

comment on column public.stock_catalogue.prix_unitaire is
  'Prix indicatif (€) pour les commandes volontaires (vêtements). La variante peut surcharger le parent.';
comment on column public.stock_catalogue.disponible_commande is
  'Article proposé à la commande volontaire (vêtements payants).';

-- Activer les familles vêtements déjà seedées + prix indicatifs.
update public.stock_catalogue
set disponible_commande = true,
    prix_unitaire = coalesce(prix_unitaire, case cle_dotation
      when 'polo' then 28
      when 'tshirt' then 18
      when 'chemise' then 35
      when 'veste' then 65
      when 'pull' then 42
      when 'pantalon' then 45
      when 'chaussures' then 55
      else 25
    end)
where coalesce(dotation_personnel, false)
  and parent_id is null
  and coalesce(cle_dotation, '') not like 'badge%';

-- Variantes : héritage logique (prix null = prix parent) ; disponibles si parent l’est.
update public.stock_catalogue v
set disponible_commande = true
from public.stock_catalogue p
where v.parent_id = p.id
  and coalesce(p.disponible_commande, false)
  and coalesce(p.dotation_personnel, false);

alter table public.commandes_vetements
  add column if not exists catalogue_id uuid references public.stock_catalogue(id) on delete set null,
  add column if not exists catalogue_parent_id uuid references public.stock_catalogue(id) on delete set null;

create index if not exists commandes_vetements_catalogue_idx
  on public.commandes_vetements (catalogue_id);

create index if not exists commandes_vetements_catalogue_parent_idx
  on public.commandes_vetements (catalogue_parent_id);

notify pgrst, 'reload schema';
