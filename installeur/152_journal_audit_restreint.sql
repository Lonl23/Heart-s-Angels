-- Journal dossier préparation : lecture réservée IT / présidence / récolteur

create or replace function public.peut_voir_journal_audit_souhait()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with me as (select role::text as role, fiche from public.profiles where id = auth.uid())
  select coalesce((
    select role in ('admin', 'president')
        or coalesce(fiche->'roles_asbl' ?| array[
             'president', 'vice_president',
             'resp_informatique', 'resp_informatique_adjoint',
             'recolteur_souhait'
           ], false)
    from me
  ), false)
$$;

grant execute on function public.peut_voir_journal_audit_souhait() to authenticated;

drop policy if exists souhait_journal_select on public.souhait_journal;
create policy souhait_journal_select on public.souhait_journal
  for select to authenticated
  using (public.peut_voir_journal_audit_souhait());

-- L’insert reste pour tout préparateur (traces entrée/sortie/modif)
drop policy if exists souhait_journal_insert on public.souhait_journal;
create policy souhait_journal_insert on public.souhait_journal
  for insert to authenticated
  with check (
    public.peut_voir_souhaits()
    and profile_id = auth.uid()
    and action in ('entree', 'sortie', 'modification')
  );

notify pgrst, 'reload schema';
