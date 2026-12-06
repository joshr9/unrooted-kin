-- Players edit the character they play (migration 20261207000000_players_edit_their_character):
-- only portrait, own words and goals, only on their own character, and only through
-- update_my_character. Runs in a rolled-back transaction: scripts/test-rls.sh
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000001a1', 'dm2@example.test'),
  ('00000000-0000-0000-0000-0000000001c1', 'dorian-player@example.test'),
  ('00000000-0000-0000-0000-0000000001c2', 'ash-player@example.test'),
  ('00000000-0000-0000-0000-0000000001d1', 'stranger2@example.test');

create temp table ctx (campaign uuid);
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
create or replace function pg_temp.affected(stmt text) returns int language plpgsql as $$
declare n int; begin execute stmt; get diagnostics n = row_count; return n; end $$;

set local role authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000001a1');
insert into ctx select public.create_campaign('Unrooted Kin', 'Dirge');
select public.add_campaign_member((select campaign from ctx), 'dorian-player@example.test', 'viewer');
select public.add_campaign_member((select campaign from ctx), 'ash-player@example.test', 'viewer');
insert into public.characters (campaign_id, id, data) select campaign, 'dorian',
  '{"id":"dorian","name":"Dorian","kind":"party","origin":"source","notes":"Surname inferred"}' from ctx;
insert into public.characters (campaign_id, id, data) select campaign, 'ash', '{"id":"ash","name":"Ash","kind":"party"}' from ctx;
select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000001c1', 'dorian');
select public.set_member_character((select campaign from ctx), '00000000-0000-0000-0000-0000000001c2', 'ash');

-- Dorian's player writes their own words, goals and portrait.
select pg_temp.as_user('00000000-0000-0000-0000-0000000001c1');
select public.update_my_character((select campaign from ctx), 'dorian', jsonb_build_object(
  'ownWords', 'A paladin who hunts the dark his family hunted.',
  'goals', '[{"id":"g1","text":"Find out what happened to my family","done":false}]'::jsonb,
  'portraitPath', 'storage:' || (select campaign from ctx) || '/portraits/d.png'));
do $$ begin
  if (select data->>'ownWords' from public.characters where id = 'dorian') not like 'A paladin%' then raise exception 'ownWords not saved'; end if;
  if (select data->'goals'->0->>'text' from public.characters where id = 'dorian') <> 'Find out what happened to my family' then raise exception 'goals not saved'; end if;
  if (select data->>'notes' from public.characters where id = 'dorian') <> 'Surname inferred' then raise exception 'other fields were touched'; end if;
  if (select data->>'editedByUser' from public.characters where id = 'dorian') <> 'true' then raise exception 'source character not marked edited'; end if;
end $$;

-- Not the note taker's fields, not someone else's character, not a direct table write.
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"notes":"mine now"}') $q$, 'can''t change notes');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"name":"Dorian the Great"}') $q$, 'can''t change name');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'ash', '{"ownWords":"Ash is boring"}') $q$, 'only change the character you play');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"goals":[{"id":"g","text":""}]}') $q$, 'goals must be');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"ownWords":42}') $q$, 'ownWords must be');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"portraitPath":"storage:other/portraits/x.png"}') $q$, 'portraits folder');
do $$ begin
  if pg_temp.affected($q$ update public.characters set data = data || '{"ownWords":"direct"}' where id = 'dorian' $q$) <> 0 then
    raise exception 'player wrote the characters table directly';
  end if;
end $$;
-- A D&D Beyond link, with or without stats; nothing else passes for one.
select public.update_my_character((select campaign from ctx), 'dorian',
  '{"sheet":{"url":"https://www.dndbeyond.com/characters/123456","ddbId":"123456","stats":{"name":"Dorian","level":10},"fetchedAt":"2026-12-06T00:00:00.000Z"}}');
do $$ begin
  if (select data->'sheet'->'stats'->>'level' from public.characters where id = 'dorian') <> '10' then raise exception 'sheet not saved'; end if;
end $$;
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"sheet":{"url":"https://evil.example/characters/1","ddbId":"1"}}') $q$, 'D&D Beyond');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"sheet":{"url":"https://www.dndbeyond.com/characters/2","ddbId":"1"}}') $q$, 'D&D Beyond');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"sheet":"https://www.dndbeyond.com/characters/1"}') $q$, 'D&D Beyond');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"sheet":{"url":"https://www.dndbeyond.com/characters/1"}}') $q$, 'D&D Beyond');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'ash', '{"sheet":null}') $q$, 'only change the character you play');
-- A full sheet with spells (about 9 KB) fits; something enormous doesn't.
select public.update_my_character((select campaign from ctx), 'dorian', jsonb_build_object('sheet', jsonb_build_object(
  'url', 'https://www.dndbeyond.com/characters/123456', 'ddbId', '123456',
  'stats', jsonb_build_object('name', 'Dorian', 'spells', (select jsonb_agg(jsonb_build_object('name', 'Spell ' || i, 'range', repeat('x', 60))) from generate_series(1, 100) i)))));
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', jsonb_build_object('sheet', jsonb_build_object(
  'url', 'https://www.dndbeyond.com/characters/123456', 'ddbId', '123456', 'stats', jsonb_build_object('name', repeat('x', 50000))))) $q$, 'D&D Beyond');
select public.update_my_character((select campaign from ctx), 'dorian', '{"sheet":null}');
-- Clearing the portrait is fine.
select public.update_my_character((select campaign from ctx), 'dorian', '{"portraitPath":null}');

-- Players may upload portraits, but not maps.
insert into storage.objects (bucket_id, name) select 'campaign-assets', campaign::text || '/portraits/mine.png' from ctx;
select pg_temp.expect_error($q$ insert into storage.objects (bucket_id, name) select 'campaign-assets', campaign::text || '/maps/x.png' from ctx $q$, 'row-level security');

-- Strangers can do neither.
select pg_temp.as_user('00000000-0000-0000-0000-0000000001d1');
select pg_temp.expect_error($q$ select public.update_my_character((select campaign from ctx), 'dorian', '{"ownWords":"hi"}') $q$, 'only change the character you play');
select pg_temp.expect_error($q$ insert into storage.objects (bucket_id, name) select 'campaign-assets', campaign::text || '/portraits/x.png' from ctx $q$, 'row-level security');

reset role;
select 'Character sheet checks passed' as result;
rollback;
