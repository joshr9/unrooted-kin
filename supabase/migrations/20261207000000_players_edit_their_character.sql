-- Players edit the character they play: portrait, "in their own words", and goals.
-- Everything else on a character (name, facts, kind, affiliations, notes) stays with editors.
-- The characters table keeps its editor-only policies; players write through this function,
-- which only touches the player fields of the character linked to them in campaign_members.

create or replace function public.update_my_character(p_campaign_id uuid, p_character_id text, p_patch jsonb)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_key text;
  v_portrait jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (
    select 1 from public.campaign_members
    where campaign_id = p_campaign_id and user_id = auth.uid() and character_id = p_character_id
  ) then
    raise exception 'You can only change the character you play';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'Nothing to save'; end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('portraitPath', 'ownWords', 'goals') then
      raise exception 'Players can''t change % on a character', v_key;
    end if;
  end loop;

  if p_patch ? 'ownWords' and (jsonb_typeof(p_patch->'ownWords') <> 'string' or length(p_patch->>'ownWords') > 20000) then
    raise exception 'ownWords must be text of at most 20000 characters';
  end if;
  if p_patch ? 'goals' and (
    jsonb_typeof(p_patch->'goals') <> 'array'
    or jsonb_array_length(p_patch->'goals') > 50
    or exists (
      select 1 from jsonb_array_elements(p_patch->'goals') g
      where jsonb_typeof(g) <> 'object'
         or jsonb_typeof(g->'id') <> 'string'
         or jsonb_typeof(g->'text') <> 'string' or length(g->>'text') not between 1 and 500
         or (g ? 'done' and jsonb_typeof(g->'done') <> 'boolean')
    )
  ) then
    raise exception 'goals must be a list of at most 50 {id, text, done}';
  end if;
  -- A portrait must be an image already uploaded into this campaign's portraits folder.
  v_portrait := p_patch->'portraitPath';
  if p_patch ? 'portraitPath' and jsonb_typeof(v_portrait) <> 'null' and (
    jsonb_typeof(v_portrait) <> 'string'
    or (v_portrait #>> '{}') not like 'storage:' || p_campaign_id::text || '/portraits/%'
  ) then
    raise exception 'portraitPath must point into this campaign''s portraits folder';
  end if;

  update public.characters
     set data = data || p_patch || jsonb_build_object(
           'updatedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           -- A source character a player has edited must survive the next source import.
           'editedByUser', coalesce(data->>'origin' = 'source', false) or coalesce((data->>'editedByUser')::boolean, false))
   where campaign_id = p_campaign_id and id = p_character_id;
  if not found then raise exception 'No character % in this campaign', p_character_id; end if;
end $$;

revoke all on function public.update_my_character(uuid, text, jsonb) from public, anon;
grant execute on function public.update_my_character(uuid, text, jsonb) to authenticated;

-- Any member may upload into the campaign's portraits folder (only "insert": they can't
-- overwrite or delete). Which portrait a character shows is still decided above.
drop policy if exists "members upload portraits" on storage.objects;
create policy "members upload portraits" on storage.objects for insert
  with check (
    bucket_id = 'campaign-assets'
    and split_part(name, '/', 2) = 'portraits'
    and public.is_campaign_member(public.campaign_of_object(name))
  );
