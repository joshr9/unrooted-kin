-- Row-level security checks. Run against a database with the migration applied:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
-- Everything runs in a transaction that is rolled back. Any failed assertion raises.
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'editor@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'viewer@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'outsider@example.test');

create temp table ctx (campaign uuid);
grant all on ctx to authenticated;

create or replace function pg_temp.as_user(p uuid) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', p::text, true) $$;

-- Owner creates a campaign and adds members.
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into ctx select public.create_campaign('Unrooted Kin', 'Dirge');
select public.add_campaign_member((select campaign from ctx), 'editor@example.test', 'editor');
select public.add_campaign_member((select campaign from ctx), 'VIEWER@example.test ', 'viewer');
insert into public.episodes (campaign_id, id, data)
  select campaign, 'ep-01', '{"id":"ep-01","order":1}' from ctx;
insert into public.locations (campaign_id, id, data)
  select campaign, 'glimmerbloom', '{"id":"glimmerbloom","name":"Glimmerbloom"}' from ctx;

do $$ begin
  if (select count(*) from public.campaign_members where campaign_id = (select campaign from ctx)) <> 3 then
    raise exception 'owner should see 3 members';
  end if;
end $$;

-- Editor: can write content, cannot manage members.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.visits (campaign_id, id, data)
  select campaign, 'v1', '{"id":"v1","locationId":"glimmerbloom","episodeId":"ep-01","sequence":1}' from ctx;
update public.locations set data = data || '{"description":"edited"}' where id = 'glimmerbloom';
do $$ begin
  if (select data->>'description' from public.locations where id = 'glimmerbloom') <> 'edited' then
    raise exception 'editor update did not apply';
  end if;
  begin
    perform public.add_campaign_member((select campaign from ctx), 'outsider@example.test', 'viewer');
    raise exception 'editor must not add members';
  exception when others then
    if sqlerrm not like 'Only owners%' then raise; end if;
  end;
  update public.campaign_members set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000000b';
  if (select role from public.campaign_members where user_id = '00000000-0000-0000-0000-00000000000b') <> 'editor' then
    raise exception 'editor promoted themselves';
  end if;
end $$;

-- Viewer: reads, but every write is refused or affects nothing.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare n int; begin
  if (select count(*) from public.locations) <> 1 then raise exception 'viewer should read locations'; end if;
  begin
    insert into public.locations (campaign_id, id, data)
      select campaign, 'x', '{"id":"x"}' from ctx;
    raise exception 'viewer insert should fail';
  exception when insufficient_privilege then null;
  end;
  update public.locations set data = data || '{"name":"hacked"}' where id = 'glimmerbloom';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'viewer update affected % rows', n; end if;
  delete from public.visits;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'viewer delete affected % rows', n; end if;
end $$;

-- Outsider: sees nothing at all.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if (select count(*) from public.campaigns) <> 0 then raise exception 'outsider sees campaigns'; end if;
  if (select count(*) from public.locations) <> 0 then raise exception 'outsider sees locations'; end if;
  if (select count(*) from public.campaign_members) <> 0 then raise exception 'outsider sees members'; end if;
  begin
    insert into public.notes (campaign_id, id, data)
      select campaign, 'n1', '{"id":"n1","body":"hi"}' from ctx;
    raise exception 'outsider insert should fail';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Integrity enforced by the database too.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  begin
    insert into public.visits (campaign_id, id, data)
      select campaign, 'v2', '{"id":"v2","locationId":"nowhere","episodeId":"ep-01","sequence":2}' from ctx;
    raise exception 'dangling visit accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.locations (campaign_id, id, data) select campaign, 'a', '{"id":"b"}' from ctx;
    raise exception 'mismatched id accepted';
  exception when check_violation then null;
  end;
  begin
    update public.campaign_members set role = 'viewer' where user_id = '00000000-0000-0000-0000-00000000000a';
    raise exception 'last owner demoted';
  exception when others then
    if sqlerrm not like '%at least one owner%' then raise; end if;
  end;
end $$;

-- Notes record their real author even if the client claims otherwise.
insert into public.notes (campaign_id, id, data)
  select campaign, 'n2', '{"id":"n2","body":"memory","authorId":"someone-else"}' from ctx;
do $$ begin
  if (select data->>'authorId' from public.notes where id = 'n2') <> '00000000-0000-0000-0000-00000000000a' then
    raise exception 'note author not stamped';
  end if;
end $$;

-- Storage: editors upload into their campaign folder; viewers and outsiders cannot.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into storage.objects (bucket_id, name)
  select 'campaign-assets', campaign::text || '/maps/world.png' from ctx;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if (select count(*) from storage.objects) <> 1 then raise exception 'viewer should read assets'; end if;
  begin
    insert into storage.objects (bucket_id, name) select 'campaign-assets', campaign::text || '/maps/x.png' from ctx;
    raise exception 'viewer upload accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if (select count(*) from storage.objects) <> 0 then raise exception 'outsider reads assets'; end if;
  begin
    insert into storage.objects (bucket_id, name) values ('campaign-assets', 'not-a-uuid/x.png');
    raise exception 'upload outside a campaign folder accepted';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Private notes: only the author sees them; viewers may keep their own private notes.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.notes (campaign_id, id, data)
  select campaign, 'secret', '{"id":"secret","body":"my theory","private":true}' from ctx;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if exists (select 1 from public.notes where id = 'secret') then raise exception 'editor sees owner private note'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into public.notes (campaign_id, id, data)
  select campaign, 'viewer-secret', '{"id":"viewer-secret","body":"mine","private":true}' from ctx;
do $$ begin
  if exists (select 1 from public.notes where id = 'secret') then raise exception 'viewer sees owner private note'; end if;
  if not exists (select 1 from public.notes where id = 'viewer-secret') then raise exception 'viewer cannot see own private note'; end if;
end $$;
-- Since the players migration, viewers (players) may share memories too.
insert into public.notes (campaign_id, id, data)
  select campaign, 'viewer-shared', '{"id":"viewer-shared","body":"shared"}' from ctx;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  if not exists (select 1 from public.notes where id = 'secret') then raise exception 'author cannot see own private note'; end if;
  if exists (select 1 from public.notes where id = 'viewer-secret') then raise exception 'owner sees viewer private note'; end if;
end $$;

-- Change history: editors append as themselves; viewers and outsiders can't write; append-only.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into public.activity_log (campaign_id, id, label, actor, changes)
  select campaign, 'h1', 'Moved Muddington', '00000000-0000-0000-0000-00000000000b', '[]' from ctx;
do $$ declare n int; begin
  begin
    insert into public.activity_log (campaign_id, id, label, actor, changes)
      select campaign, 'h2', 'forged', '00000000-0000-0000-0000-00000000000a', '[]' from ctx;
    raise exception 'editor wrote history as someone else';
  exception when insufficient_privilege then null;
  end;
  delete from public.activity_log where id = 'h1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'history entry deleted'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if not exists (select 1 from public.activity_log where id = 'h1') then raise exception 'viewer cannot read history'; end if;
  begin
    insert into public.activity_log (campaign_id, id, label, changes) select campaign, 'h3', 'x', '[]' from ctx;
    raise exception 'viewer wrote history';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if exists (select 1 from public.activity_log) then raise exception 'outsider reads history'; end if;
end $$;

-- App admins change roles in campaigns they belong to, even as a player; outsiders still can't.
reset role;
insert into public.app_admins (user_id) values ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if not public.is_app_admin() then raise exception 'admin not recognised'; end if;
  if (select count(*) from public.app_admins) <> 1 then raise exception 'admin should see only their own row'; end if;
  update public.campaign_members set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000000c';
  if (select role from public.campaign_members where user_id = '00000000-0000-0000-0000-00000000000c') <> 'owner' then
    raise exception 'admin player could not switch to DM';
  end if;
  update public.campaign_members set role = 'viewer' where user_id = '00000000-0000-0000-0000-00000000000c';
  if (select role from public.campaign_members where user_id = '00000000-0000-0000-0000-00000000000c') <> 'viewer' then
    raise exception 'admin could not switch back to player';
  end if;
  begin
    insert into public.app_admins (user_id) values ('00000000-0000-0000-0000-00000000000b');
    raise exception 'admin granted admin from the app';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
update public.campaign_members set role = 'viewer' where user_id = '00000000-0000-0000-0000-00000000000b';
reset role;
do $$ begin
  if (select role from public.campaign_members where user_id = '00000000-0000-0000-0000-00000000000b') <> 'editor' then
    raise exception 'admin outside the campaign changed a role';
  end if;
end $$;

-- An admin who plays as a player may still edit anything, but never reads private notes.
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
update public.locations set data = data || '{"description":"admin edit"}' where id = 'glimmerbloom';
do $$ begin
  if not public.can_edit_campaign((select campaign from ctx)) then raise exception 'admin player cannot edit'; end if;
  if not public.is_campaign_owner((select campaign from ctx)) then raise exception 'admin player lacks DM access'; end if;
  if (select data->>'description' from public.locations where id = 'glimmerbloom') <> 'admin edit' then
    raise exception 'admin player could not edit a place';
  end if;
  if exists (select 1 from public.notes where id = 'secret') then raise exception 'admin sees another member''s private note'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if public.can_edit_campaign((select campaign from ctx)) then raise exception 'admin outside the campaign can edit'; end if;
end $$;
-- The DM edits a player's shared memory (authorship stays), but not their private one.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.notes set data = data || '{"body":"tidied by the DM"}' where id = 'viewer-shared';
update public.notes set data = data || '{"body":"peeked"}' where id = 'viewer-secret';
reset role;
do $$ begin
  if (select data->>'body' from public.notes where id = 'viewer-shared') <> 'tidied by the DM' then
    raise exception 'DM could not edit a shared memory';
  end if;
  if (select data->>'authorId' from public.notes where id = 'viewer-shared') <> '00000000-0000-0000-0000-00000000000c' then
    raise exception 'DM edit changed the author';
  end if;
  if (select data->>'body' from public.notes where id = 'viewer-secret') <> 'mine' then
    raise exception 'DM edited a private memory';
  end if;
end $$;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
update public.notes set data = data || '{"body":"note taker edit"}' where id = 'viewer-shared';
reset role;
do $$ begin
  if (select data->>'body' from public.notes where id = 'viewer-shared') <> 'tidied by the DM' then
    raise exception 'note taker edited someone else''s memory';
  end if;
end $$;
-- The rest checks plain roles.
delete from public.app_admins;

-- Shared turn order: the DM publishes it, every member reads it, nobody else writes it.
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.table_turns (campaign_id, state)
  select campaign, '{"round":1,"turnId":"pc-x","order":[]}' from ctx;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if (select count(*) from public.table_turns) <> 1 then raise exception 'player cannot read the turn order'; end if;
  update public.table_turns set state = null;
  if (select state from public.table_turns) is null then raise exception 'player changed the turn order'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  update public.table_turns set state = null;
  if (select state from public.table_turns) is null then raise exception 'note taker changed the turn order'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  if (select count(*) from public.table_turns) <> 0 then raise exception 'outsider sees the turn order'; end if;
  begin
    insert into public.table_turns (campaign_id, state) select campaign, '{}' from ctx on conflict (campaign_id) do update set state = '{}';
    raise exception 'outsider wrote the turn order';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.table_turns set state = null;
do $$ begin
  if (select state from public.table_turns) is not null then raise exception 'DM could not clear the turn order'; end if;
end $$;

reset role;
select 'RLS checks passed' as result;
rollback;
