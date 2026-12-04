-- Joining by claiming one of the Kin.
--
-- The DM (owner) shares a join link: https://unrootedkin.com/join/<code>. Someone who signs in
-- from it sees the Kin and claims one that's free; that makes them a player (viewer) linked to
-- that character. Without the code nobody can join, so a stranger who signs up gets nothing.
-- The DM can replace the code at any time, which retires the old link.
-- Apply after 20261205000000_players_and_characters.sql.

create table if not exists public.campaign_join_codes (
  campaign_id uuid primary key references public.campaigns(id) on delete cascade,
  code text not null unique check (length(code) >= 16),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
alter table public.campaign_join_codes enable row level security;
-- Only owners read the code. Everyone else goes through the functions below.
create policy "owners read join code" on public.campaign_join_codes
  for select using (public.is_campaign_owner(campaign_id));

-- gen_random_uuid() is core Postgres (no pgcrypto/search_path concerns): 24 hex chars from two UUIDs, ~90 random bits.
create or replace function public.new_join_code()
returns text language sql volatile
as $$ select left(replace(gen_random_uuid()::text, '-', ''), 12) || left(replace(gen_random_uuid()::text, '-', ''), 12) $$;

-- Owners: the campaign's join code, created on first use.
create or replace function public.campaign_join_code(p_campaign_id uuid)
returns text language plpgsql security definer set search_path = public
as $$
declare v_code text;
begin
  if not public.is_campaign_owner(p_campaign_id) then raise exception 'Only the DM can see the join link'; end if;
  select code into v_code from public.campaign_join_codes where campaign_id = p_campaign_id;
  if v_code is null then
    insert into public.campaign_join_codes (campaign_id, code) values (p_campaign_id, public.new_join_code())
      on conflict (campaign_id) do nothing;
    select code into v_code from public.campaign_join_codes where campaign_id = p_campaign_id;
  end if;
  return v_code;
end $$;

-- Owners: retire the current link and make a new one.
create or replace function public.reset_join_code(p_campaign_id uuid)
returns text language plpgsql security definer set search_path = public
as $$
declare v_code text := public.new_join_code();
begin
  if not public.is_campaign_owner(p_campaign_id) then raise exception 'Only the DM can change the join link'; end if;
  insert into public.campaign_join_codes (campaign_id, code) values (p_campaign_id, v_code)
    on conflict (campaign_id) do update set code = excluded.code, created_at = now(), created_by = auth.uid();
  return v_code;
end $$;

-- Anyone signed in with a valid code: the campaign and which of the Kin are still free.
-- Reveals only party characters' ids and names, nothing else from the campaign.
create or replace function public.join_preview(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare v_campaign uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select campaign_id into v_campaign from public.campaign_join_codes where code = trim(p_code);
  if v_campaign is null then raise exception 'This join link is not valid any more. Ask the DM for a new one.'; end if;
  return (
    select jsonb_build_object(
      'campaignId', c.id,
      'name', c.name,
      'worldName', c.world_name,
      'myRole', (select role from public.campaign_members where campaign_id = c.id and user_id = auth.uid()),
      'myCharacterId', (select character_id from public.campaign_members where campaign_id = c.id and user_id = auth.uid()),
      'characters', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', ch.id,
                 'name', ch.data->>'name',
                 'claimed', exists (select 1 from public.campaign_members m
                                    where m.campaign_id = c.id and m.character_id = ch.id and m.user_id <> auth.uid()))
               order by ch.data->>'name')
        from public.characters ch
        where ch.campaign_id = c.id and ch.data->>'kind' = 'party'
      ), '[]'::jsonb)
    )
    from public.campaigns c where c.id = v_campaign
  );
end $$;

-- Claim one of the Kin with a valid code (or join without a character: p_character_id null).
-- New members join as players. Existing members keep their role; this only sets their character.
create or replace function public.claim_character(p_code text, p_character_id text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_campaign uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select campaign_id into v_campaign from public.campaign_join_codes where code = trim(p_code);
  if v_campaign is null then raise exception 'This join link is not valid any more. Ask the DM for a new one.'; end if;
  if p_character_id is not null and not exists (
    select 1 from public.characters where campaign_id = v_campaign and id = p_character_id and data->>'kind' = 'party'
  ) then
    raise exception 'Only the Kin can be claimed';
  end if;
  if p_character_id is not null and exists (
    select 1 from public.campaign_members
    where campaign_id = v_campaign and character_id = p_character_id and user_id <> auth.uid()
  ) then
    raise exception 'Someone else already plays that character';
  end if;
  insert into public.campaign_members (campaign_id, user_id, role, email)
    values (v_campaign, auth.uid(), 'viewer', (select lower(email) from auth.users where id = auth.uid()))
    on conflict (campaign_id, user_id) do nothing;
  if p_character_id is not null then
    perform public.set_member_character(v_campaign, auth.uid(), p_character_id);
  end if;
  return v_campaign;
exception when unique_violation then
  raise exception 'Someone else already plays that character';
end $$;

-- Players may switch only to another free member of the Kin; the DM can link anyone to anyone.
create or replace function public.set_member_character(p_campaign_id uuid, p_user_id uuid, p_character_id text)
returns void language plpgsql security definer set search_path = public
as $$
declare v_owner boolean := public.is_campaign_owner(p_campaign_id);
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not (v_owner or (p_user_id = auth.uid() and public.is_campaign_member(p_campaign_id))) then
    raise exception 'Only the DM can change another member''s character';
  end if;
  if not exists (select 1 from public.campaign_members where campaign_id = p_campaign_id and user_id = p_user_id) then
    raise exception 'That person is not a member of this campaign';
  end if;
  if p_character_id is not null and not exists (
    select 1 from public.characters where campaign_id = p_campaign_id and id = p_character_id
      and (v_owner or data->>'kind' = 'party')
  ) then
    raise exception 'Only the Kin can be claimed';
  end if;
  if p_character_id is not null and exists (
    select 1 from public.campaign_members
    where campaign_id = p_campaign_id and character_id = p_character_id and user_id <> p_user_id
  ) then
    raise exception 'Someone else already plays that character';
  end if;
  update public.campaign_members set character_id = p_character_id
    where campaign_id = p_campaign_id and user_id = p_user_id;
  if p_character_id is not null then
    update public.notes
      set data = jsonb_set(data, '{authorCharacterId}', to_jsonb(p_character_id), true)
      where campaign_id = p_campaign_id
        and data->>'authorId' = p_user_id::text
        and coalesce(data->>'authorCharacterId', '') = '';
  end if;
end $$;

revoke all on function public.new_join_code() from public, anon, authenticated;
revoke all on function public.campaign_join_code(uuid) from public, anon;
revoke all on function public.reset_join_code(uuid) from public, anon;
revoke all on function public.join_preview(text) from public, anon;
revoke all on function public.claim_character(text, text) from public, anon;
grant execute on function public.campaign_join_code(uuid) to authenticated;
grant execute on function public.reset_join_code(uuid) to authenticated;
grant execute on function public.join_preview(text) to authenticated;
grant execute on function public.claim_character(text, text) to authenticated;
