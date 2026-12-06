-- Players link their character's D&D Beyond sheet, and keep the stats the atlas pulls from it.
-- update_my_character gains one player field, "sheet"; everything else is unchanged from
-- 20261207000000_players_edit_their_character.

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
    if v_key not in ('portraitPath', 'ownWords', 'goals', 'sheet') then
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
  -- A sheet is a D&D Beyond character link (and the stats the atlas pulled from it), or nothing.
  if p_patch ? 'sheet' and jsonb_typeof(p_patch->'sheet') <> 'null' and (
    -- "is distinct from" and coalesce: a missing key must fail the check, not slip past as null.
    jsonb_typeof(p_patch->'sheet') is distinct from 'object'
    or jsonb_typeof(p_patch->'sheet'->'ddbId') is distinct from 'string'
    or coalesce(p_patch->'sheet'->>'ddbId', '') !~ '^[0-9]{1,12}$'
    or jsonb_typeof(p_patch->'sheet'->'url') is distinct from 'string'
    or (p_patch->'sheet'->>'url') is distinct from ('https://www.dndbeyond.com/characters/' || (p_patch->'sheet'->>'ddbId'))
    or coalesce(jsonb_typeof(p_patch->'sheet'->'stats'), 'null') not in ('object', 'null')
    or length((p_patch->'sheet')::text) > 8000
  ) then
    raise exception 'sheet must be a D&D Beyond character link';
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
