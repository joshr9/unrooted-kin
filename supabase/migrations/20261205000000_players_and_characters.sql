-- Players, their characters, and memories they own.
--
-- Roles after this migration:
--   owner  — everything an editor can do, plus managing members and character links.
--   editor — the note taker: episodes, places, characters, lore, images.
--   viewer — a player: reads the campaign, and adds, edits and deletes their OWN memories
--            (shared or private) directly. Can't change any other content.
-- A private memory is visible to its author only. All of this is enforced here, not in the UI.
-- Written to run on Postgres 14+ (the local test cluster) as well as Supabase.

-- ── Character links: one character per player per campaign ───────────────────
alter table public.campaign_members add column if not exists character_id text;
-- Two players can't claim the same character in one campaign.
create unique index if not exists campaign_members_one_player_per_character
  on public.campaign_members (campaign_id, character_id) where character_id is not null;
-- No foreign key to characters on purpose: a JSON "replace all" import deletes and re-inserts
-- every character, and links should survive that. A link to a missing character shows as none.

-- Link a member to a character, or unlink with null. Members set their own; owners set anyone's.
-- (Members can't update campaign_members directly: only owners have an update policy.)
-- The member's earlier memories that don't name a character yet take this one.
create or replace function public.set_member_character(p_campaign_id uuid, p_user_id uuid, p_character_id text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not (public.is_campaign_owner(p_campaign_id)
          or (p_user_id = auth.uid() and public.is_campaign_member(p_campaign_id))) then
    raise exception 'Only owners can change another member''s character';
  end if;
  if not exists (select 1 from public.campaign_members where campaign_id = p_campaign_id and user_id = p_user_id) then
    raise exception 'That person is not a member of this campaign';
  end if;
  if p_character_id is not null and not exists (
    select 1 from public.characters where campaign_id = p_campaign_id and id = p_character_id
  ) then
    raise exception 'No character % in this campaign', p_character_id;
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
revoke all on function public.set_member_character(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_character(uuid, uuid, text) to authenticated;

-- ── Notes: authorship is decided by the database ─────────────────────────────
-- authorId is the signed-in user; authorCharacterId is their linked character at the time of
-- writing. Neither can be forged or changed by an update.
create or replace function public.stamp_note_author()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.data := jsonb_set(new.data, '{authorId}', coalesce(to_jsonb(auth.uid()::text), 'null'::jsonb), true);
    new.data := jsonb_set(new.data, '{authorCharacterId}',
      coalesce(to_jsonb((select character_id from public.campaign_members
                         where campaign_id = new.campaign_id and user_id = auth.uid())), 'null'::jsonb), true);
  else
    new.data := jsonb_set(new.data, '{authorId}', coalesce(old.data->'authorId', 'null'::jsonb), true);
    -- Keep the character it was written as; a note written before its author picked a
    -- character takes the author's current one.
    new.data := jsonb_set(new.data, '{authorCharacterId}', coalesce(
      nullif(old.data->'authorCharacterId', 'null'::jsonb),
      to_jsonb((select character_id from public.campaign_members
                where campaign_id = old.campaign_id and user_id::text = old.data->>'authorId')),
      'null'::jsonb), true);
  end if;
  return new;
end $$;
-- (trigger notes_author from the first migration already calls this function)

create or replace function public.is_private_note(p_data jsonb)
returns boolean language sql immutable
as $$ select coalesce((p_data->>'private')::boolean, false) $$;

drop policy if exists "members read shared notes, authors read their private ones" on public.notes;
drop policy if exists "editors add notes; members add private notes" on public.notes;
drop policy if exists "editors edit shared notes; authors edit their private notes" on public.notes;
drop policy if exists "editors delete shared notes; authors delete their private notes" on public.notes;

create policy "members read shared notes; authors read their own" on public.notes
  for select using (
    public.is_campaign_member(campaign_id)
    and (not public.is_private_note(data) or data->>'authorId' = auth.uid()::text)
  );
-- Any member adds memories (shared or private); the trigger stamps them as the author.
create policy "members add their own notes" on public.notes
  for insert with check (
    public.is_campaign_member(campaign_id) and data->>'authorId' = auth.uid()::text
  );
create policy "authors edit their own notes" on public.notes
  for update
  using (public.is_campaign_member(campaign_id) and data->>'authorId' = auth.uid()::text)
  with check (public.is_campaign_member(campaign_id) and data->>'authorId' = auth.uid()::text);
-- Authors delete their own; owners may also remove a shared memory (moderation). Nobody
-- else's private notes can be touched, or even seen.
create policy "authors delete their own notes; owners remove shared ones" on public.notes
  for delete using (
    public.is_campaign_member(campaign_id)
    and (data->>'authorId' = auth.uid()::text
         or (public.is_campaign_owner(campaign_id) and not public.is_private_note(data)))
  );

-- ── Change history ───────────────────────────────────────────────────────────
-- Private notes never go into the shared history (every member can read it).
create or replace function public.history_mentions_private_note(p_changes jsonb)
returns boolean language sql immutable
as $$
  select exists (
    select 1 from jsonb_array_elements(p_changes) c
    where c->>'collection' = 'notes'
      and (public.is_private_note(coalesce(c->'after', '{}'::jsonb))
           or public.is_private_note(coalesce(c->'before', '{}'::jsonb)))
  )
$$;

-- Players' history entries may only be about their own notes.
create or replace function public.history_only_own_notes(p_changes jsonb)
returns boolean language sql stable
as $$
  select jsonb_array_length(p_changes) > 0 and not exists (
    select 1 from jsonb_array_elements(p_changes) c
    where c->>'collection' is distinct from 'notes'
       or coalesce(c->'after'->>'authorId', c->'before'->>'authorId') is distinct from auth.uid()::text
  )
$$;

drop policy if exists "editors append history" on public.activity_log;
create policy "members append history as themselves" on public.activity_log
  for insert with check (
    actor = auth.uid()
    and public.is_campaign_member(campaign_id)
    and not public.history_mentions_private_note(changes)
    and (public.can_edit_campaign(campaign_id) or public.history_only_own_notes(changes))
  );

-- Earlier versions could log private notes into the shared history. Strip them out.
update public.activity_log a
  set changes = coalesce((
    select jsonb_agg(c) from jsonb_array_elements(a.changes) c
    where not (c->>'collection' = 'notes'
               and (public.is_private_note(coalesce(c->'after', '{}'::jsonb))
                    or public.is_private_note(coalesce(c->'before', '{}'::jsonb))))
  ), '[]'::jsonb)
  where public.history_mentions_private_note(a.changes);
delete from public.activity_log where changes = '[]'::jsonb;

-- ── First-run import: claim it so it can't run twice at once ─────────────────
alter table public.campaigns add column if not exists source_import_started_at timestamptz;

-- Returns true for exactly one caller: an editor of a campaign whose import hasn't started
-- (or started over 10 minutes ago and evidently failed).
create or replace function public.claim_source_import(p_campaign_id uuid)
returns boolean language plpgsql security definer set search_path = public
as $$
declare v_ok boolean;
begin
  if not public.can_edit_campaign(p_campaign_id) then return false; end if;
  update public.campaigns set source_import_started_at = now()
    where id = p_campaign_id
      and (source_import_started_at is null or source_import_started_at < now() - interval '10 minutes')
      and not exists (select 1 from public.episodes where campaign_id = p_campaign_id)
    returning true into v_ok;
  return coalesce(v_ok, false);
end $$;
revoke all on function public.claim_source_import(uuid) from public, anon;
grant execute on function public.claim_source_import(uuid) to authenticated;
