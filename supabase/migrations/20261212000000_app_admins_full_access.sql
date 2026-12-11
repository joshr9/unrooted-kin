-- App admins get full access in campaigns they belong to, whatever their role there. They keep
-- playing as a player; the app lets them switch what it shows (DM, note taker, player) without
-- touching their role. The database can't see that switch, so it allows an admin everything.
--
-- Private notes stay with their author: nothing here reads or changes someone else's.

-- Every policy goes through these two, so widening them covers the whole schema.
create or replace function public.can_edit_campaign(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce(public.campaign_role_of(p_campaign_id) in ('owner', 'editor'), false)
      or (public.is_app_admin() and public.is_campaign_member(p_campaign_id))
$$;

create or replace function public.is_campaign_owner(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce(public.campaign_role_of(p_campaign_id) = 'owner', false)
      or (public.is_app_admin() and public.is_campaign_member(p_campaign_id))
$$;

-- The DM (and so an admin) edits anyone's shared memory, not only removes it. It stays shared:
-- the DM can't make someone else's memory private. The author trigger keeps authorship as it was.
drop policy if exists "authors edit their own notes" on public.notes;
drop policy if exists "authors edit their own notes; the DM edits shared ones" on public.notes;
create policy "authors edit their own notes; the DM edits shared ones" on public.notes
  for update
  using (
    public.is_campaign_member(campaign_id)
    and (data->>'authorId' = auth.uid()::text
         or (public.is_campaign_owner(campaign_id) and not public.is_private_note(data)))
  )
  with check (
    public.is_campaign_member(campaign_id)
    and (data->>'authorId' = auth.uid()::text
         or (public.is_campaign_owner(campaign_id) and not public.is_private_note(data)))
  );
