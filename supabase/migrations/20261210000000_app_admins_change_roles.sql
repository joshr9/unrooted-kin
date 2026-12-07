-- App admins: a short allowlist of accounts that may change any member's role in a campaign they
-- belong to, whatever their own role there. Lets the people running the site switch between DM,
-- note taker and player to see each view, and recover if they demote themselves.
--
-- Nobody can grant this from the app: there are no insert/update/delete policies. Add rows in the
-- Supabase SQL editor (it runs as a superuser), e.g.
--   insert into public.app_admins (user_id) select id from auth.users where email = '…';
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;

-- Each admin can see their own row, so the app knows to show the role picker.
drop policy if exists "admins read their own row" on public.app_admins;
create policy "admins read their own row" on public.app_admins
  for select using (user_id = auth.uid());

create or replace function public.is_app_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.app_admins where user_id = auth.uid()) $$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

-- Owners change roles as before; an app admin may too, in campaigns they're a member of.
-- keep_one_owner still stops the last DM from being demoted.
drop policy if exists "owners change roles" on public.campaign_members;
create policy "owners change roles" on public.campaign_members
  for update
  using (public.is_campaign_owner(campaign_id) or (public.is_app_admin() and public.is_campaign_member(campaign_id)))
  with check (public.is_campaign_owner(campaign_id) or (public.is_app_admin() and public.is_campaign_member(campaign_id)));
