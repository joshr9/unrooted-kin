-- Unrooted Kin — campaign atlas schema.
-- Access model: a user can read a campaign's rows only if they are a member;
-- owners and editors can write; only owners manage membership. Enforced by RLS here,
-- not by the UI. The browser only ever holds the anon key.

create extension if not exists pgcrypto;

-- ── Campaigns & membership ────────────────────────────────────────────────────
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  world_name text not null default '',
  description text not null default '',
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create type public.campaign_role as enum ('owner', 'editor', 'viewer');

create table public.campaign_members (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.campaign_role not null default 'viewer',
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
create index on public.campaign_members (user_id);

-- Role lookup used by every policy. SECURITY DEFINER avoids recursive RLS on campaign_members.
create or replace function public.campaign_role_of(p_campaign_id uuid)
returns public.campaign_role
language sql stable security definer set search_path = public
as $$
  select role from public.campaign_members
  where campaign_id = p_campaign_id and user_id = auth.uid()
$$;

create or replace function public.is_campaign_member(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.campaign_role_of(p_campaign_id) is not null $$;

create or replace function public.can_edit_campaign(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.campaign_role_of(p_campaign_id) in ('owner', 'editor'), false) $$;

create or replace function public.is_campaign_owner(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.campaign_role_of(p_campaign_id) = 'owner', false) $$;

alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;

create policy "members read campaign" on public.campaigns
  for select using (public.is_campaign_member(id));
create policy "owners edit campaign" on public.campaigns
  for update using (public.is_campaign_owner(id)) with check (public.is_campaign_owner(id));
create policy "owners delete campaign" on public.campaigns
  for delete using (public.is_campaign_owner(id));
-- Inserts go through create_campaign() so the creator always becomes owner.

create policy "members read members" on public.campaign_members
  for select using (public.is_campaign_member(campaign_id));
create policy "owners change roles" on public.campaign_members
  for update using (public.is_campaign_owner(campaign_id)) with check (public.is_campaign_owner(campaign_id));
create policy "owners remove members, members leave" on public.campaign_members
  for delete using (public.is_campaign_owner(campaign_id) or user_id = auth.uid());
-- Inserts go through add_campaign_member().

-- Never leave a campaign without an owner.
create or replace function public.keep_one_owner()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if (tg_op = 'DELETE' and old.role = 'owner')
     or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    if exists (select 1 from public.campaigns where id = old.campaign_id) and not exists (
      select 1 from public.campaign_members
      where campaign_id = old.campaign_id and role = 'owner' and user_id <> old.user_id
    ) then
      raise exception 'A campaign must keep at least one owner';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger campaign_members_keep_owner
  before update or delete on public.campaign_members
  for each row execute function public.keep_one_owner();

create or replace function public.create_campaign(p_name text, p_world_name text default '')
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into public.campaigns (name, world_name, created_by)
    values (p_name, coalesce(p_world_name, ''), auth.uid()) returning id into v_id;
  insert into public.campaign_members (campaign_id, user_id, role, email)
    values (v_id, auth.uid(), 'owner', (select email from auth.users where id = auth.uid()));
  return v_id;
end $$;

-- Owners add existing users (they must have signed in once) by email.
create or replace function public.add_campaign_member(p_campaign_id uuid, p_email text, p_role public.campaign_role)
returns void language plpgsql security definer set search_path = public
as $$
declare v_user uuid;
begin
  if not public.is_campaign_owner(p_campaign_id) then
    raise exception 'Only owners can add members';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'No account for %. Ask them to sign in once, then add them again.', p_email;
  end if;
  insert into public.campaign_members (campaign_id, user_id, role, email)
    values (p_campaign_id, v_user, p_role, lower(trim(p_email)))
  on conflict (campaign_id, user_id) do update set role = excluded.role;
end $$;

revoke all on function public.create_campaign(text, text) from public, anon;
revoke all on function public.add_campaign_member(uuid, text, public.campaign_role) from public, anon;
grant execute on function public.create_campaign(text, text) to authenticated;
grant execute on function public.add_campaign_member(uuid, text, public.campaign_role) to authenticated;

-- ── Campaign content ──────────────────────────────────────────────────────────
-- Each record is stored whole in `data` (validated by the app's Zod schemas on read and write).
-- Stable text ids are unique per campaign. Key relations are mirrored into generated
-- columns so the database enforces them too.

create or replace function public.touch_updated()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'maps', 'locations', 'location_changes', 'episodes', 'episode_texts', 'visits',
    'events', 'characters', 'lore_entries', 'notes', 'import_questions'
  ] loop
    execute format($f$
      create table public.%1$I (
        campaign_id uuid not null references public.campaigns(id) on delete cascade,
        id text not null check (length(id) between 1 and 120),
        data jsonb not null check (jsonb_typeof(data) = 'object'),
        updated_at timestamptz not null default now(),
        updated_by uuid default auth.uid(),
        primary key (campaign_id, id)
      );
      alter table public.%1$I enable row level security;
      create policy "members read" on public.%1$I for select using (public.is_campaign_member(campaign_id));
      create policy "editors insert" on public.%1$I for insert with check (public.can_edit_campaign(campaign_id));
      create policy "editors update" on public.%1$I for update
        using (public.can_edit_campaign(campaign_id)) with check (public.can_edit_campaign(campaign_id));
      create policy "editors delete" on public.%1$I for delete using (public.can_edit_campaign(campaign_id));
      create trigger %1$s_touch before insert or update on public.%1$I
        for each row execute function public.touch_updated();
    $f$, t);
  end loop;
end $$;

-- The record's own id must match the row id (episode_texts are keyed by episodeId).
alter table public.maps add constraint maps_id_matches check (data->>'id' = id);
alter table public.locations add constraint locations_id_matches check (data->>'id' = id);
alter table public.location_changes add constraint location_changes_id_matches check (data->>'id' = id);
alter table public.episodes add constraint episodes_id_matches check (data->>'id' = id);
alter table public.episode_texts add constraint episode_texts_id_matches check (data->>'episodeId' = id);
alter table public.visits add constraint visits_id_matches check (data->>'id' = id);
alter table public.events add constraint events_id_matches check (data->>'id' = id);
alter table public.characters add constraint characters_id_matches check (data->>'id' = id);
alter table public.lore_entries add constraint lore_entries_id_matches check (data->>'id' = id);
alter table public.notes add constraint notes_id_matches check (data->>'id' = id);
alter table public.import_questions add constraint import_questions_id_matches check (data->>'id' = id);

-- Relations enforced in the database.
alter table public.visits
  add column location_id text generated always as (data->>'locationId') stored,
  add column episode_id text generated always as (data->>'episodeId') stored,
  add constraint visits_location_fk foreign key (campaign_id, location_id)
    references public.locations (campaign_id, id) on delete cascade,
  add constraint visits_episode_fk foreign key (campaign_id, episode_id)
    references public.episodes (campaign_id, id) on delete cascade;

alter table public.location_changes
  add column location_id text generated always as (data->>'locationId') stored,
  add column episode_id text generated always as (data->>'episodeId') stored,
  add constraint changes_location_fk foreign key (campaign_id, location_id)
    references public.locations (campaign_id, id) on delete cascade,
  add constraint changes_episode_fk foreign key (campaign_id, episode_id)
    references public.episodes (campaign_id, id) on delete cascade;

alter table public.episode_texts
  add constraint episode_texts_episode_fk foreign key (campaign_id, id)
    references public.episodes (campaign_id, id) on delete cascade;

alter table public.events
  add column episode_id text generated always as (data->>'episodeId') stored,
  add constraint events_episode_fk foreign key (campaign_id, episode_id)
    references public.episodes (campaign_id, id) on delete cascade;

create index on public.visits (campaign_id, location_id);
create index on public.events (campaign_id, episode_id);

-- Player notes always record who wrote them.
create or replace function public.stamp_note_author()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.data := jsonb_set(new.data, '{authorId}', to_jsonb(auth.uid()::text), true);
  else
    new.data := jsonb_set(new.data, '{authorId}', coalesce(old.data->'authorId', 'null'::jsonb), true);
  end if;
  return new;
end $$;
create trigger notes_author before insert or update on public.notes
  for each row execute function public.stamp_note_author();

-- Source records players deleted, so re-running the notes import doesn't resurrect them.
create table public.deleted_records (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  collection text not null,
  record_id text not null,
  deleted_at timestamptz not null default now(),
  deleted_by uuid default auth.uid(),
  primary key (campaign_id, collection, record_id)
);
alter table public.deleted_records enable row level security;
create policy "members read" on public.deleted_records for select using (public.is_campaign_member(campaign_id));
create policy "editors insert" on public.deleted_records for insert with check (public.can_edit_campaign(campaign_id));
create policy "editors update" on public.deleted_records for update
  using (public.can_edit_campaign(campaign_id)) with check (public.can_edit_campaign(campaign_id));

-- ── Image storage ─────────────────────────────────────────────────────────────
-- Private bucket; objects live under "<campaign_id>/<kind>/<file>". Reads use signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campaign-assets', 'campaign-assets', false, 26214400,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'])
on conflict (id) do nothing;

create or replace function public.campaign_of_object(p_name text)
returns uuid language sql immutable
as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f-]{36}$'
              then split_part(p_name, '/', 1)::uuid end
$$;

create policy "members read campaign assets" on storage.objects for select
  using (bucket_id = 'campaign-assets' and public.is_campaign_member(public.campaign_of_object(name)));
create policy "editors upload campaign assets" on storage.objects for insert
  with check (bucket_id = 'campaign-assets' and public.can_edit_campaign(public.campaign_of_object(name)));
create policy "editors update campaign assets" on storage.objects for update
  using (bucket_id = 'campaign-assets' and public.can_edit_campaign(public.campaign_of_object(name)))
  with check (bucket_id = 'campaign-assets' and public.can_edit_campaign(public.campaign_of_object(name)));
create policy "editors delete campaign assets" on storage.objects for delete
  using (bucket_id = 'campaign-assets' and public.can_edit_campaign(public.campaign_of_object(name)));
