-- Players read their own characters and campaign_player_view, not the DM's data.

-- The *_write_dm policies cover select too, so DMs (and co-DMs) keep full access.
drop policy if exists notes_read_members on public.notes;
drop policy if exists log_entries_read_members on public.log_entries;
drop policy if exists encounters_read_members on public.encounters;
drop policy if exists encounter_events_read_members on public.encounter_events;
drop policy if exists encounter_participants_read_members on public.encounter_participants;

-- Security definer: policies on pcs and pc_assignments would otherwise refer to
-- each other, which Postgres rejects as infinite recursion.
create or replace function public.plays_character(target_pc_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.pc_assignments a
    where a.pc_id = target_pc_id and a.user_id = auth.uid()
  );
$$;
revoke execute on function public.plays_character(uuid) from public, anon;
grant execute on function public.plays_character(uuid) to authenticated;

drop policy if exists pcs_read_members on public.pcs;
drop policy if exists pcs_read_own_or_dm on public.pcs;
create policy pcs_read_own_or_dm
  on public.pcs
  for select
  to authenticated
  using (
    public.plays_character(id)
    or exists (
      select 1 from public.campaign_members m
      where m.campaign_id = pcs.campaign_id
        and m.user_id = auth.uid()
        -- A player must see the character they just created to assign it.
        and (m.role = 'dm' or pcs.created_by = auth.uid())
    )
  );

drop policy if exists pc_assignments_read_members on public.pc_assignments;
drop policy if exists pc_assignments_read_own_or_dm on public.pc_assignments;
create policy pc_assignments_read_own_or_dm
  on public.pc_assignments
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.campaign_members m
      where m.campaign_id = pc_assignments.campaign_id
        and m.user_id = auth.uid()
        and m.role = 'dm'
    )
  );

-- Party characters no player has taken yet (still assigned to the DM), for the
-- "Who are you?" page. Never returns the sheet or the PIN.
create or replace function public.list_open_characters()
returns table (
  pc_id uuid,
  campaign_id uuid,
  name text,
  player_name text,
  race text,
  class_name text,
  level text,
  visual jsonb,
  has_pin boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.campaign_id, p.name, p.data->>'playerName', p.data->>'race',
         p.data->>'className', p.data->>'level', p.data->'visual',
         coalesce(p.data->>'pin', '') <> ''
  from public.campaign_members m
  join public.campaigns c on c.id = m.campaign_id
  join public.pc_assignments a on a.campaign_id = c.id and a.user_id = c.dm_user_id
  join public.pcs p on p.id = a.pc_id
  where m.user_id = auth.uid() and m.role = 'player'
  order by p.created_at, p.id;
$$;
revoke execute on function public.list_open_characters() from public, anon;
grant execute on function public.list_open_characters() to authenticated;

-- Gives an open character to the player who knows its PIN.
create or replace function public.claim_character(p_pc_id uuid, p_pin text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.pc_assignments a
  set user_id = auth.uid(), assigned_at = now()
  from public.pcs p, public.campaigns c, public.campaign_members m
  where a.pc_id = p_pc_id
    and p.id = a.pc_id
    and p.data->>'pin' = p_pin
    and p_pin <> ''
    and c.id = a.campaign_id
    and a.user_id = c.dm_user_id
    and m.campaign_id = a.campaign_id
    and m.user_id = auth.uid()
    and m.role = 'player';
  if found then
    return true;
  end if;
  perform pg_sleep(1); -- slows down guessing
  return false;
end;
$$;
revoke execute on function public.claim_character(uuid, text) from public, anon;
grant execute on function public.claim_character(uuid, text) to authenticated;
