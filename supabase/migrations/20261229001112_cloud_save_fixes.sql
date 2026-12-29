-- Make cloud saves work for a campaign's own DM.

-- 1. RLS on pcs, encounters, notes and log_entries requires a 'dm' row in
--    campaign_members, but nothing created one. Create it with the campaign.
create or replace function public.add_campaign_dm_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.campaign_members (campaign_id, user_id, role)
  values (new.id, new.dm_user_id, 'dm')
  on conflict (campaign_id, user_id) do update set role = 'dm';
  return new;
end;
$$;

revoke execute on function public.add_campaign_dm_member() from public;

drop trigger if exists campaigns_add_dm_member on public.campaigns;
create trigger campaigns_add_dm_member
after insert on public.campaigns
for each row execute function public.add_campaign_dm_member();

insert into public.campaign_members (campaign_id, user_id, role)
select id, dm_user_id, 'dm' from public.campaigns
on conflict (campaign_id, user_id) do update set role = 'dm';

-- 2. Events are replayed in order. created_at ties within a batch, so store it.
alter table public.encounter_events
  add column if not exists seq integer not null default 0;

create index if not exists encounter_events_order_idx
  on public.encounter_events (encounter_id, seq);

-- 3. A DM may move a PC between two campaigns they run. created_by stays fixed.
create or replace function public.prevent_pc_identity_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.campaign_id <> old.campaign_id
     and not (public.is_campaign_dm(old.campaign_id) and public.is_campaign_dm(new.campaign_id)) then
    raise exception 'cannot change campaign_id' using errcode = '42501';
  end if;
  if new.created_by <> old.created_by then
    raise exception 'cannot change created_by' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 4. Custom monsters belong to the DM, not to one campaign.
create table if not exists public.user_monsters (
  id uuid primary key,
  user_id uuid not null default auth.uid(),
  data jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists user_monsters_user_idx on public.user_monsters (user_id);

alter table public.user_monsters enable row level security;

drop policy if exists user_monsters_own on public.user_monsters;
create policy user_monsters_own
  on public.user_monsters
  for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
