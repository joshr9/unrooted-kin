-- Player access rules (migration 20261205000000_players_and_characters):
-- own memories only, private hidden from everyone else, character links, history privacy,
-- and the one-time source import claim. Runs in a rolled-back transaction:
--   scripts/test-rls.sh   (or psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/players.test.sql)
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'dm@example.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'scribe@example.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'luna-player@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'bram-player@example.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'stranger@example.test');

create temp table ctx (campaign uuid);
grant all on ctx to authenticated;
create or replace function pg_temp.as_user(p uuid) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', p::text, true) $$;
-- Expect a statement to fail with an error message containing `fragment`.
create or replace function pg_temp.expect_error(stmt text, fragment text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'expected failure (%) but it succeeded: %', fragment, stmt;
exception when others then
  if sqlerrm like 'expected failure%' or sqlerrm not ilike '%' || fragment || '%' then raise; end if;
end $$;
create or replace function pg_temp.affected(stmt text) returns int language plpgsql as $$
declare n int; begin execute stmt; get diagnostics n = row_count; return n; end $$;

set local role authenticated;

-- Owner (DM) sets up: a note taker (editor), two players (viewers), two party characters.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into ctx select public.create_campaign('Unrooted Kin', 'Dirge');
select public.add_campaign_member((select campaign from ctx), 'scribe@example.test', 'editor');
select public.add_campaign_member((select campaign from ctx), 'luna-player@example.test', 'viewer');
select public.add_campaign_member((select campaign from ctx), 'bram-player@example.test', 'viewer');
insert into public.characters (campaign_id, id, data) select campaign, 'luna', '{"id":"luna","name":"Luna","kind":"party"}' from ctx;
insert into public.characters (campaign_id, id, data) select campaign, 'bram', '{"id":"bram","name":"Bram","kind":"party"}' from ctx;
insert into public.locations (campaign_id, id, data) select campaign, 'fallcrest', '{"id":"fallcrest","name":"Fallcrest"}' from ctx;

-- ── Source import claim: exactly once ──────────────────────────────────────
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  if public.claim_source_import((select campaign from ctx)) then raise exception 'a player claimed the import'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  if not public.claim_source_import((select campaign from ctx)) then raise exception 'first claim refused'; end if;
  if public.claim_source_import((select campaign from ctx)) then raise exception 'import claimed twice'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  if public.claim_source_import((select campaign from ctx)) then raise exception 'second editor claimed a running import'; end if;
end $$;

-- ── Character links ────────────────────────────────────────────────────────
-- A player writes a memory before picking a character…
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into public.notes (campaign_id, id, data)
  select campaign, 'luna-early', '{"id":"luna-early","body":"before I picked"}' from ctx;
-- …then links themself to Luna. The earlier memory picks up the character.
select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000000c1', 'luna');
do $$ begin
  if (select character_id from public.campaign_members where user_id = '00000000-0000-0000-0000-0000000000c1') <> 'luna' then
    raise exception 'player could not link own character';
  end if;
  if (select data->>'authorCharacterId' from public.notes where id = 'luna-early') is distinct from 'luna' then
    raise exception 'earlier memory not attributed to the new character';
  end if;
end $$;
select pg_temp.expect_error(
  $q$ select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000000c2', 'bram') $q$,
  'Only the DM');
-- Players can't edit membership rows directly (no role or link changes).
do $$ begin
  if pg_temp.affected($q$ update public.campaign_members set character_id = 'bram', role = 'owner'
                         where user_id = '00000000-0000-0000-0000-0000000000c1' $q$) <> 0 then
    raise exception 'player updated a membership row directly';
  end if;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.expect_error(
  $q$ select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000000c2', 'luna') $q$,
  'already plays');
select pg_temp.expect_error(
  $q$ select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000000c2', 'nobody') $q$,
  'Only the Kin');

-- The owner links Bram's player and can see every link.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000000c2', 'bram');
do $$ begin
  if (select count(*) from public.campaign_members where character_id is not null) <> 2 then
    raise exception 'owner should see both links';
  end if;
end $$;
-- An outsider can't link themselves into a campaign.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect_error(
  $q$ select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000000d1', 'luna') $q$,
  'Only the DM');

-- ── Memories: players add shared and private ones, stamped with their character ──
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into public.notes (campaign_id, id, data) select campaign, 'luna-shared',
  '{"id":"luna-shared","body":"The pond is east","locationId":"fallcrest","characterId":"bram","authorId":"forged","authorCharacterId":"bram"}' from ctx;
insert into public.notes (campaign_id, id, data) select campaign, 'luna-secret',
  '{"id":"luna-secret","body":"I took the stone","private":true}' from ctx;
do $$ begin
  if (select data->>'authorId' from public.notes where id = 'luna-shared') <> '00000000-0000-0000-0000-0000000000c1' then
    raise exception 'author not stamped';
  end if;
  if (select data->>'authorCharacterId' from public.notes where id = 'luna-shared') <> 'luna' then
    raise exception 'author character forged or not stamped';
  end if;
  if (select data->>'characterId' from public.notes where id = 'luna-shared') <> 'bram' then
    raise exception 'memory should keep its character tag';
  end if;
end $$;
-- Edit own memory; authorship can't be rewritten by the update.
update public.notes set data = data || '{"body":"The pond is due east","authorId":"x","authorCharacterId":"bram"}' where id = 'luna-shared';
do $$ begin
  if (select data->>'body' from public.notes where id = 'luna-shared') <> 'The pond is due east' then raise exception 'author edit failed'; end if;
  if (select data->>'authorId' from public.notes where id = 'luna-shared') <> '00000000-0000-0000-0000-0000000000c1'
     or (select data->>'authorCharacterId' from public.notes where id = 'luna-shared') <> 'luna' then
    raise exception 'update rewrote authorship';
  end if;
end $$;

-- The other player: sees the shared memory, not the private one; can't change either.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
do $$ begin
  if not exists (select 1 from public.notes where id = 'luna-shared') then raise exception 'player cannot see shared memory'; end if;
  if exists (select 1 from public.notes where id = 'luna-secret') then raise exception 'player sees another''s private note'; end if;
  if pg_temp.affected($q$ update public.notes set data = data || '{"body":"vandalised"}' where id = 'luna-shared' $q$) <> 0 then
    raise exception 'player edited another''s memory';
  end if;
  if pg_temp.affected($q$ delete from public.notes where id in ('luna-shared', 'luna-secret') $q$) <> 0 then
    raise exception 'player deleted another''s memory';
  end if;
end $$;
-- Taking over someone's note id through an upsert is refused too.
select pg_temp.expect_error(
  $q$ insert into public.notes (campaign_id, id, data) select campaign, 'luna-shared', '{"id":"luna-shared","body":"mine now"}' from ctx
      on conflict (campaign_id, id) do update set data = excluded.data $q$,
  'row-level security');
-- Players still can't touch campaign content.
do $$ begin
  if pg_temp.affected($q$ update public.locations set data = data || '{"name":"Pondcrest"}' $q$) <> 0 then
    raise exception 'player edited a place';
  end if;
  if pg_temp.affected($q$ update public.characters set data = data || '{"name":"Bramble"}' where id = 'bram' $q$) <> 0 then
    raise exception 'player edited their own character sheet';
  end if;
end $$;
select pg_temp.expect_error(
  $q$ insert into public.episodes (campaign_id, id, data) select campaign, 'ep-x', '{"id":"ep-x","order":1}' from ctx $q$,
  'row-level security');

-- The note taker (editor) and the owner: shared yes, private no; only the owner may remove a shared one.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  if not exists (select 1 from public.notes where id = 'luna-shared') then raise exception 'editor cannot see shared memory'; end if;
  if exists (select 1 from public.notes where id = 'luna-secret') then raise exception 'editor sees a private note'; end if;
  if pg_temp.affected($q$ update public.notes set data = data || '{"body":"rewritten"}' where id = 'luna-shared' $q$) <> 0 then
    raise exception 'editor rewrote a player''s memory';
  end if;
  if pg_temp.affected($q$ delete from public.notes where id = 'luna-shared' $q$) <> 0 then
    raise exception 'editor deleted a player''s memory';
  end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  if exists (select 1 from public.notes where id = 'luna-secret') then raise exception 'owner sees a private note'; end if;
  if pg_temp.affected($q$ delete from public.notes where id = 'luna-secret' $q$) <> 0 then
    raise exception 'owner deleted a private note';
  end if;
  if pg_temp.affected($q$ delete from public.notes where id = 'luna-shared' $q$) <> 1 then
    raise exception 'owner could not remove a shared memory';
  end if;
end $$;

-- The author deletes their own private note.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  if pg_temp.affected($q$ delete from public.notes where id = 'luna-secret' $q$) <> 1 then
    raise exception 'author could not delete own private note';
  end if;
end $$;

-- ── History: players log their own memories; private notes never enter history ──
insert into public.activity_log (campaign_id, id, label, actor, changes)
  select campaign, 'p1', 'Added a memory', '00000000-0000-0000-0000-0000000000c1',
    '[{"collection":"notes","key":"luna-early","before":null,"after":{"id":"luna-early","authorId":"00000000-0000-0000-0000-0000000000c1"}}]' from ctx;
select pg_temp.expect_error(
  $q$ insert into public.activity_log (campaign_id, id, label, actor, changes) select campaign, 'p2', 'x', '00000000-0000-0000-0000-0000000000c1',
      '[{"collection":"notes","key":"s","before":null,"after":{"id":"s","private":true,"authorId":"00000000-0000-0000-0000-0000000000c1"}}]' from ctx $q$,
  'row-level security');
select pg_temp.expect_error(
  $q$ insert into public.activity_log (campaign_id, id, label, actor, changes) select campaign, 'p3', 'x', '00000000-0000-0000-0000-0000000000c1',
      '[{"collection":"locations","key":"fallcrest","before":null,"after":{"id":"fallcrest"}}]' from ctx $q$,
  'row-level security');
select pg_temp.expect_error(
  $q$ insert into public.activity_log (campaign_id, id, label, actor, changes) select campaign, 'p4', 'x', '00000000-0000-0000-0000-0000000000c1',
      '[{"collection":"notes","key":"n","before":null,"after":{"id":"n","authorId":"00000000-0000-0000-0000-0000000000c2"}}]' from ctx $q$,
  'row-level security');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.expect_error(
  $q$ insert into public.activity_log (campaign_id, id, label, actor, changes) select campaign, 'e1', 'x', '00000000-0000-0000-0000-0000000000b1',
      '[{"collection":"notes","key":"s","before":{"id":"s","private":true},"after":null}]' from ctx $q$,
  'row-level security');

-- Outsiders see no memories and no links.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$ begin
  if exists (select 1 from public.notes) then raise exception 'outsider sees notes'; end if;
  if exists (select 1 from public.campaign_members) then raise exception 'outsider sees members'; end if;
end $$;

reset role;
select 'Player access checks passed' as result;
rollback;
