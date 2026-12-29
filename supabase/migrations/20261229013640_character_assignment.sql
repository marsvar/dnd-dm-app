-- The DM decides who plays which character. Replaces the PIN.

-- 1. Only the player who has a character now, and the DM, may open it. Before this,
--    whoever created it could still read it after the DM gave it to someone else.
drop policy if exists pcs_read_own_or_dm on public.pcs;
drop policy if exists pcs_read_player_or_dm on public.pcs;
create policy pcs_read_player_or_dm
  on public.pcs
  for select
  to authenticated
  using (
    public.plays_character(id)
    or exists (
      select 1 from public.campaign_members m
      where m.campaign_id = pcs.campaign_id
        and m.user_id = auth.uid()
        and m.role = 'dm'
    )
  );

-- 2. A player must not be able to take back a character the DM removed from them.
--    Players add characters through create_invite_pc, which runs on the server.
drop policy if exists pc_assignments_insert_self_or_dm on public.pc_assignments;
drop policy if exists pc_assignments_insert_dm on public.pc_assignments;
create policy pc_assignments_insert_dm
  on public.pc_assignments
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = pc_assignments.campaign_id
        and m.user_id = auth.uid()
        and m.role = 'dm'
    )
  );

drop policy if exists pcs_insert_member_self on public.pcs;
drop policy if exists pcs_insert_dm on public.pcs;
create policy pcs_insert_dm
  on public.pcs
  for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.campaign_members m
      where m.campaign_id = pcs.campaign_id
        and m.user_id = auth.uid()
        and m.role = 'dm'
    )
  );

-- 3. Remove the PIN.
drop function if exists public.claim_character(uuid, text);
drop function if exists public.list_open_characters();
update public.pcs set data = data - 'pin' where data ? 'pin';

-- 4. An invite can carry a character. Without one, the player creates their own.
alter table public.campaign_invites
  add column if not exists pc_id uuid references public.pcs(id) on delete cascade;
create index if not exists campaign_invites_pc_idx on public.campaign_invites (pc_id);

-- 5. Who has joined, for the DM's Party page. Empty for everyone but the DM.
create or replace function public.list_campaign_players(p_campaign_id uuid)
returns table (user_id uuid, display_name text)
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id,
         coalesce(nullif(trim(u.raw_user_meta_data->>'display_name'), ''), u.email, 'Player')
  from public.campaign_members m
  left join auth.users u on u.id = m.user_id
  where m.campaign_id = p_campaign_id
    and m.role = 'player'
    and public.is_campaign_dm(p_campaign_id)
  order by m.joined_at, m.user_id;
$$;
revoke execute on function public.list_campaign_players(uuid) from public, anon;
grant execute on function public.list_campaign_players(uuid) to authenticated;

-- 6. Joins the campaign and takes the character in the invite. Trusts p_user_id, so
--    only the server may run it.
create or replace function public.accept_character_invite(p_context_id uuid, p_user_id uuid)
returns table (status text, pc_id uuid, campaign_id uuid)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_context public.invite_contexts%rowtype;
  v_invite public.campaign_invites%rowtype;
  v_dm uuid;
  v_holder uuid;
begin
  select * into v_context from public.invite_contexts where id = p_context_id;
  if not found or v_context.expires_at <= now() then
    return query select 'invalid_context', null::uuid, null::uuid;
    return;
  end if;
  if v_context.user_id is distinct from p_user_id then
    return query select 'context_bound', null::uuid, null::uuid;
    return;
  end if;

  select * into v_invite from public.campaign_invites where id = v_context.invite_id for update;
  if not found or v_invite.pc_id is null or v_invite.role <> 'player'
     or v_invite.status = 'revoked' or v_invite.expires_at <= now() then
    return query select 'invite_invalid', null::uuid, null::uuid;
    return;
  end if;
  if v_invite.reserved_for_user_id is not null and v_invite.reserved_for_user_id <> p_user_id then
    return query select 'invite_reserved', null::uuid, null::uuid;
    return;
  end if;

  select dm_user_id into v_dm from public.campaigns where id = v_invite.campaign_id;
  if v_dm = p_user_id then
    return query select 'own_campaign', null::uuid, null::uuid;
    return;
  end if;

  select a.user_id into v_holder
  from public.pc_assignments a
  where a.pc_id = v_invite.pc_id and a.campaign_id = v_invite.campaign_id
  for update;

  -- The DM holds characters nobody plays. A used link works again only while the
  -- player still has the character, so it cannot undo the DM's decision.
  if v_holder is null
     or (v_holder <> p_user_id and (v_holder <> v_dm or v_invite.status = 'accepted')) then
    return query select 'character_taken', null::uuid, null::uuid;
    return;
  end if;

  insert into public.campaign_members (campaign_id, user_id, role)
  values (v_invite.campaign_id, p_user_id, 'player')
  on conflict (campaign_id, user_id) do nothing;

  update public.pc_assignments a
  set user_id = p_user_id, assigned_at = now()
  where a.pc_id = v_invite.pc_id and a.user_id <> p_user_id;

  update public.campaign_invites i
  set status = 'accepted', reserved_for_user_id = p_user_id, accepted_by_user_id = p_user_id,
      accepted_at = coalesce(i.accepted_at, now()), updated_at = now()
  where i.id = v_invite.id;

  return query select 'completed', v_invite.pc_id, v_invite.campaign_id;
end;
$$;
revoke execute on function public.accept_character_invite(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_character_invite(uuid, uuid) to service_role;
