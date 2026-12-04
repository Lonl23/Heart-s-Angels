-- Changement de plaque terrain : motif + photo obligatoires si une plaque était déjà prévue.

drop function if exists public.maj_plaque_vecteur(uuid, text, text);
drop function if exists public.maj_plaque_vecteur(uuid, text, text, text, jsonb);

create or replace function public.maj_plaque_vecteur(
  p_souhait uuid,
  p_vecteur text,
  p_plaque text,
  p_motif text default null,
  p_photo jsonb default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb;
  vs jsonb;
  i int;
  v jsonb;
  plaque text := trim(coalesce(p_plaque, ''));
  ancienne text := '';
  prevue text := '';
  motif text := trim(coalesce(p_motif, ''));
  histo jsonb;
  entree jsonb;
  trouve boolean := false;
  a_change boolean := false;
begin
  if public.est_souhait_demo(p_souhait) then
    return public.formation_appliquer(p_souhait, 'plaque', plaque, null, null, null);
  end if;
  if p_souhait is null or p_vecteur is null or p_vecteur = '' then
    return json_build_object('ok', false, 'error', 'vecteur manquant');
  end if;
  if not (public.suis_affecte(p_souhait) or public.peut_voir_souhaits()) then
    return json_build_object('ok', false, 'error', 'non autorisé');
  end if;
  select coalesce(mission, '{}'::jsonb) into m from public.souhaits where id = p_souhait for update;
  if not found then
    return json_build_object('ok', false, 'error', 'souhait introuvable');
  end if;
  vs := coalesce(m->'vecteurs', '[]'::jsonb);
  if jsonb_typeof(vs) <> 'array' then vs := '[]'::jsonb; end if;

  for i in 0 .. coalesce(jsonb_array_length(vs), 0) - 1 loop
    if vs->i->>'id' = p_vecteur then
      trouve := true;
      v := vs->i;
      ancienne := trim(coalesce(v->>'plaque', ''));
      prevue := trim(coalesce(v->>'plaque_prevue', ''));
      if prevue = '' and ancienne <> '' then
        prevue := ancienne;
      end if;

      -- Changement d’une plaque déjà prévue → motif + photo obligatoires.
      if ancienne <> '' and plaque <> '' and lower(ancienne) <> lower(plaque) then
        a_change := true;
        if length(motif) < 5 then
          return json_build_object(
            'ok', false,
            'error', 'Indiquez pourquoi vous changez la plaque prévue (au moins 5 caractères).',
            'code', 'motif_requis'
          );
        end if;
        if p_photo is null
          or nullif(btrim(coalesce(p_photo->>'path', '')), '') is null then
          return json_build_object(
            'ok', false,
            'error', 'Ajoutez une photo expliquant le changement de plaque.',
            'code', 'photo_requis'
          );
        end if;
        histo := coalesce(v->'plaque_changements', '[]'::jsonb);
        if jsonb_typeof(histo) <> 'array' then histo := '[]'::jsonb; end if;
        entree := jsonb_build_object(
          'at', to_jsonb(now()),
          'by', to_jsonb(auth.uid()),
          'de', to_jsonb(ancienne),
          'vers', to_jsonb(plaque),
          'motif', to_jsonb(motif),
          'photo', p_photo
        );
        histo := histo || jsonb_build_array(entree);
        v := jsonb_set(v, '{plaque_changements}', histo, true);
        v := jsonb_set(v, '{plaque_changement_motif}', to_jsonb(motif), true);
        v := jsonb_set(v, '{plaque_changement_photo}', p_photo, true);
        v := jsonb_set(v, '{plaque_changement_at}', to_jsonb(now()), true);
      end if;

      if prevue = '' and plaque <> '' then
        prevue := plaque;
      end if;
      if prevue <> '' then
        v := jsonb_set(v, '{plaque_prevue}', to_jsonb(prevue), true);
      end if;
      v := jsonb_set(v, '{plaque}', to_jsonb(plaque), true);
      vs := jsonb_set(vs, array[i::text], v, true);
    end if;
  end loop;

  if not trouve then
    return json_build_object('ok', false, 'error', 'vecteur introuvable');
  end if;

  m := jsonb_set(m, '{vecteurs}', vs, true);
  update public.souhaits set mission = m where id = p_souhait;

  if plaque <> '' and not exists (
    select 1 from public.plaques_vehicules pv where lower(pv.plaque) = lower(plaque)
  ) then
    begin
      insert into public.plaques_vehicules (plaque) values (plaque);
    exception when unique_violation then
      null;
    end;
  end if;

  return json_build_object(
    'ok', true,
    'plaque', plaque,
    'plaque_prevue', nullif(prevue, ''),
    'changement', a_change
  );
end
$$;

grant execute on function public.maj_plaque_vecteur(uuid, text, text, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
