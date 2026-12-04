-- Joining by claiming one of the Kin (migration 20261206000000_join_by_claiming_a_character).
-- Runs in a rolled-back transaction: npm run test:rls
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'dm@example.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'luna-player@example.test'),
  ('00000000-0000-0000-0000-0000000000e3', 'bram-player@example.test'),
  ('00000000-0000-0000-0000-0000000000e4', 'scribe@example.test'),
  ('00000000-0000-0000-0000-0000000000e5', 'stranger@example.test');

create temp table ctx (campaign uuid, code text, old_code text);
grant all on ctx to authenticated;
create or replace function pg_temp.as_user(p uuid) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', p::text, true) $$;
create or replace function pg_temp.expect_error(stmt text, fragment text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'expected failure (%) but it succeeded: %', fragment, stmt;
exception when others then
  if sqlerrm like 'expected failure%' or sqlerrm not ilike '%' || fragment || '%' then raise; end if;
end $$;

set local role authenticated;

-- The DM creates the campaign (and is its owner), with the Kin and an NPC.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
insert into ctx (campaign) select public.create_campaign('Unrooted Kin', 'Dirge');
insert into public.characters (campaign_id, id, data) select campaign, 'luna', '{"id":"luna","name":"Luna","kind":"party"}' from ctx;
insert into public.characters (campaign_id, id, data) select campaign, 'bram', '{"id":"bram","name":"Bram","kind":"party"}' from ctx;
insert into public.characters (campaign_id, id, data) select campaign, 'grace', '{"id":"grace","name":"Grace","kind":"npc"}' from ctx;
update ctx set code = public.campaign_join_code(campaign);
do $$ begin
  if length((select code from ctx)) < 16 then raise exception 'join code too short'; end if;
  if public.campaign_join_code((select campaign from ctx)) <> (select code from ctx) then raise exception 'join code not stable'; end if;
  if (select role from public.campaign_members where user_id = '00000000-0000-0000-0000-0000000000e1') <> 'owner' then
    raise exception 'DM should be owner';
  end if;
end $$;

-- A player who signs in for the first time sees the Kin (not NPCs) and claims Luna.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
do $$ declare p jsonb := public.join_preview((select code from ctx)); begin
  if p->>'name' <> 'Unrooted Kin' then raise exception 'preview missing campaign'; end if;
  if p->'myRole' <> 'null'::jsonb then raise exception 'not a member yet'; end if;
  if jsonb_array_length(p->'characters') <> 2 then raise exception 'preview should list only the Kin: %', p->'characters'; end if;
  -- Still not a member, so nothing else is readable.
  if exists (select 1 from public.characters) then raise exception 'preview leaked membership'; end if;
end $$;
do $$ begin perform public.claim_character((select code from ctx), 'luna'); end $$;
do $$ begin
  if (select role::text || ':' || character_id from public.campaign_members where user_id = '00000000-0000-0000-0000-0000000000e2') <> 'viewer:luna' then
    raise exception 'claim did not make a player linked to Luna';
  end if;
  if not exists (select 1 from public.locations where false) and (select count(*) from public.characters) <> 3 then
    raise exception 'new player cannot read the campaign';
  end if;
  -- Players can't read the join code.
  if exists (select 1 from public.campaign_join_codes) then raise exception 'player reads join code'; end if;
end $$;
select pg_temp.expect_error($q$ select public.campaign_join_code((select campaign from ctx)) $q$, 'Only the DM');
select pg_temp.expect_error($q$ select public.reset_join_code((select campaign from ctx)) $q$, 'Only the DM');
-- Claiming again doesn't change the role; switching to an NPC isn't allowed for players.
do $$ begin perform public.claim_character((select code from ctx), 'luna'); end $$;
select pg_temp.expect_error($q$ select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000000e2', 'grace') $q$, 'Only the Kin');

-- A second player: Luna shows as claimed and can't be taken; NPCs can't be claimed; Bram can.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e3');
do $$ declare p jsonb := public.join_preview((select code from ctx)); begin
  if not (select (c->>'claimed')::boolean from jsonb_array_elements(p->'characters') c where c->>'id' = 'luna') then
    raise exception 'Luna should show as claimed';
  end if;
end $$;
select pg_temp.expect_error($q$ select public.claim_character((select code from ctx), 'luna') $q$, 'already plays');
select pg_temp.expect_error($q$ select public.claim_character((select code from ctx), 'grace') $q$, 'Only the Kin');
select pg_temp.expect_error($q$ select public.claim_character('not-the-code-at-all', 'bram') $q$, 'not valid');
do $$ begin
  if exists (select 1 from public.campaign_members where user_id = '00000000-0000-0000-0000-0000000000e3') then
    raise exception 'failed claims must not create a membership';
  end if;
end $$;
do $$ begin perform public.claim_character((select code from ctx), 'bram'); end $$;

-- The note taker joins through the link without a character; the DM makes them an editor.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e4');
do $$ begin perform public.claim_character((select code from ctx), null); end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
update public.campaign_members set role = 'editor' where user_id = '00000000-0000-0000-0000-0000000000e4';
do $$ begin
  if (select role from public.campaign_members where user_id = '00000000-0000-0000-0000-0000000000e4') <> 'editor' then
    raise exception 'DM could not promote the note taker';
  end if;
end $$;

-- The DM retires the link: the old one stops working; the DM can link anyone, NPCs included.
update ctx set old_code = code, code = public.reset_join_code(campaign);
select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000000e4', 'grace');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e5');
select pg_temp.expect_error($q$ select public.join_preview((select old_code from ctx)) $q$, 'not valid');
select pg_temp.expect_error($q$ select public.claim_character((select old_code from ctx), null) $q$, 'not valid');
do $$ begin
  if exists (select 1 from public.campaigns) then raise exception 'stranger sees the campaign'; end if;
end $$;

reset role;
select 'Join checks passed' as result;
rollback;
