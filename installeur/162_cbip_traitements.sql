-- Référentiel CBIP (VOSDCI + posologie HYR) pour l’encodage des traitements.
-- Source : exports publics CBIP (Tableau DCI / RCM), mise à jour mensuelle.

create extension if not exists pg_trgm;
create extension if not exists unaccent;

create table if not exists public.cbip_produits (
  cnk text primary key,
  marque text,
  specialite text not null,
  dci text,
  dosage text,
  voie text,
  posologie text,
  mis_a_jour_at timestamptz not null default now()
);

create index if not exists cbip_produits_marque_trgm on public.cbip_produits using gin (marque gin_trgm_ops);
create index if not exists cbip_produits_specialite_trgm on public.cbip_produits using gin (specialite gin_trgm_ops);
create index if not exists cbip_produits_dci_trgm on public.cbip_produits using gin (dci gin_trgm_ops);

alter table public.cbip_produits enable row level security;
drop policy if exists cbip_produits_lecture on public.cbip_produits;
create policy cbip_produits_lecture on public.cbip_produits
  for select to authenticated using (true);

grant select on public.cbip_produits to authenticated, anon;

create or replace function public.cbip_upsert_batch(p jsonb)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int := 0;
begin
  insert into public.cbip_produits (cnk, marque, specialite, dci, dosage, voie, posologie, mis_a_jour_at)
  select
    nullif(btrim(x->>'c'), ''),
    nullif(btrim(x->>'m'), ''),
    coalesce(nullif(btrim(x->>'s'), ''), '?'),
    nullif(btrim(x->>'d'), ''),
    nullif(btrim(x->>'dos'), ''),
    nullif(btrim(x->>'v'), ''),
    nullif(btrim(x->>'p'), ''),
    now()
  from jsonb_array_elements(coalesce(p, '[]'::jsonb)) x
  where nullif(btrim(x->>'c'), '') is not null
  on conflict (cnk) do update set
    marque = excluded.marque,
    specialite = excluded.specialite,
    dci = excluded.dci,
    dosage = excluded.dosage,
    voie = excluded.voie,
    posologie = excluded.posologie,
    mis_a_jour_at = now();
  get diagnostics n = row_count;
  return n;
end
$$;

revoke all on function public.cbip_upsert_batch(jsonb) from public, anon, authenticated;
grant execute on function public.cbip_upsert_batch(jsonb) to service_role;

create or replace function public.chercher_cbip(p_q text, p_limit int default 20)
returns table (
  cnk text,
  marque text,
  specialite text,
  dci text,
  dosage text,
  voie text,
  posologie text,
  score real
)
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select nullif(btrim(p_q), '') as raw,
           lower(unaccent(nullif(btrim(p_q), ''))) as n
  )
  select
    c.cnk, c.marque, c.specialite, c.dci, c.dosage, c.voie, c.posologie,
    greatest(
      similarity(lower(unaccent(coalesce(c.marque, ''))), q.n),
      similarity(lower(unaccent(coalesce(c.specialite, ''))), q.n),
      similarity(lower(unaccent(coalesce(c.dci, ''))), q.n),
      case when lower(unaccent(coalesce(c.marque, ''))) like '%' || q.n || '%' then 0.85 else 0 end,
      case when lower(unaccent(coalesce(c.specialite, ''))) like '%' || q.n || '%' then 0.8 else 0 end,
      case when lower(unaccent(coalesce(c.dci, ''))) like '%' || q.n || '%' then 0.75 else 0 end
    )::real as score
  from public.cbip_produits c, q
  where q.n is not null
    and length(q.n) >= 2
    and (
      lower(unaccent(coalesce(c.marque, ''))) like '%' || q.n || '%'
      or lower(unaccent(coalesce(c.specialite, ''))) like '%' || q.n || '%'
      or lower(unaccent(coalesce(c.dci, ''))) like '%' || q.n || '%'
      or c.marque % q.raw
      or c.specialite % q.raw
      or c.dci % q.raw
    )
  order by score desc, c.marque nulls last, c.specialite
  limit greatest(1, least(coalesce(p_limit, 20), 40));
$$;

revoke all on function public.chercher_cbip(text, int) from public;
grant execute on function public.chercher_cbip(text, int) to authenticated, anon, service_role;

-- Métadonnées CBIP sur les traitements encodés.
alter table public.souhait_medicaments
  add column if not exists dci text,
  add column if not exists marque text,
  add column if not exists cbip_cnk text,
  add column if not exists posologie_cbip text;

notify pgrst, 'reload schema';
