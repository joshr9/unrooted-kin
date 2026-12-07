-- The turn order players see during a fight: what the DM screen publishes from its tracker, one
-- row per campaign. Only names, the round, whose turn it is and conditions go here; monster HP
-- and AC stay on the DM's device. `state` is null when no fight is running.
create table if not exists public.table_turns (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  state jsonb,
  updated_at timestamptz not null default now()
);
alter table public.table_turns enable row level security;

drop policy if exists "members read the turn order" on public.table_turns;
create policy "members read the turn order" on public.table_turns
  for select using (public.is_campaign_member(campaign_id));

drop policy if exists "the DM publishes the turn order" on public.table_turns;
create policy "the DM publishes the turn order" on public.table_turns
  for insert with check (public.is_campaign_owner(campaign_id));

drop policy if exists "the DM updates the turn order" on public.table_turns;
create policy "the DM updates the turn order" on public.table_turns
  for update using (public.is_campaign_owner(campaign_id)) with check (public.is_campaign_owner(campaign_id));

drop policy if exists "the DM clears the turn order" on public.table_turns;
create policy "the DM clears the turn order" on public.table_turns
  for delete using (public.is_campaign_owner(campaign_id));
