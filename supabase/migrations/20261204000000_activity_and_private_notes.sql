-- Change history (undo/restore) and private player notes.

create table public.activity_log (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  id text not null,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  actor_name text,
  label text not null,
  undoes text,
  changes jsonb not null check (jsonb_typeof(changes) = 'array'),
  primary key (campaign_id, id)
);
create index on public.activity_log (campaign_id, at desc);
alter table public.activity_log enable row level security;
create policy "members read history" on public.activity_log
  for select using (public.is_campaign_member(campaign_id));
-- Only editors write history, and always as themselves.
create policy "editors append history" on public.activity_log
  for insert with check (public.can_edit_campaign(campaign_id) and actor = auth.uid());
-- History is append-only: no update/delete policies.

-- Private notes: a note with data->>'private' = 'true' is visible to its author only.
drop policy "members read" on public.notes;
create policy "members read shared notes, authors read their private ones" on public.notes
  for select using (
    public.is_campaign_member(campaign_id)
    and (coalesce((data->>'private')::boolean, false) = false or data->>'authorId' = auth.uid()::text)
  );
-- Any member (viewers included) may keep private notes of their own; shared notes still need an editor.
drop policy "editors insert" on public.notes;
create policy "editors add notes; members add private notes" on public.notes
  for insert with check (
    public.is_campaign_member(campaign_id)
    and (public.can_edit_campaign(campaign_id) or coalesce((data->>'private')::boolean, false))
  );
drop policy "editors update" on public.notes;
create policy "editors edit shared notes; authors edit their private notes" on public.notes
  for update
  using (
    public.is_campaign_member(campaign_id)
    and (
      (coalesce((data->>'private')::boolean, false) = false and public.can_edit_campaign(campaign_id))
      or data->>'authorId' = auth.uid()::text
    )
  )
  with check (
    public.is_campaign_member(campaign_id)
    and (public.can_edit_campaign(campaign_id) or coalesce((data->>'private')::boolean, false))
  );
drop policy "editors delete" on public.notes;
create policy "editors delete shared notes; authors delete their private notes" on public.notes
  for delete using (
    public.is_campaign_member(campaign_id)
    and (
      (coalesce((data->>'private')::boolean, false) = false and public.can_edit_campaign(campaign_id))
      or data->>'authorId' = auth.uid()::text
    )
  );
