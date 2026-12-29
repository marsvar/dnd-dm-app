-- Who may use the app, who may lead campaigns, and who manages users.
--
-- Three independent things about an account:
--   status      pending until an admin approves it, or until the user opens a valid invite
--               link. Only approved accounts reach any data.
--   is_dm       may create campaigns. Being DM or player in a campaign is still per campaign.
--   admin_role  'admin' approves accounts and gives DM permission. 'site_admin' manages everything.
--
-- The first site admin is set by hand, see supabase/tests/README.md.

create table if not exists public.user_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  is_dm boolean not null default false,
  admin_role text check (admin_role in ('admin', 'site_admin')),
  -- Asked for DM permission and nobody has answered yet.
  wants_dm boolean not null default false,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

alter table public.user_access enable row level security;

-- Users see their own row. All changes go through the functions below.
drop policy if exists user_access_read_own on public.user_access;
create policy user_access_read_own
  on public.user_access
  for select
  to authenticated
  using (user_id = auth.uid());
revoke all on public.user_access from anon, authenticated;
grant select on public.user_access to authenticated;

-- Everyone already registered is approved. Those who lead a campaign keep doing so.
insert into public.user_access (user_id, status, is_dm)
select u.id, 'approved', exists (select 1 from public.campaigns c where c.dm_user_id = u.id)
from auth.users u
on conflict (user_id) do nothing;

-- New accounts wait. wants_dm comes from the sign-up form and is only a request.
create or replace function public.add_user_access()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_access (user_id, wants_dm)
  values (new.id, coalesce(new.raw_user_meta_data->>'wants_dm', '') = 'true')
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke execute on function public.add_user_access() from public, anon, authenticated;

drop trigger if exists users_add_access on auth.users;
create trigger users_add_access
after insert on auth.users
for each row execute function public.add_user_access();

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_access a
    where a.user_id = auth.uid() and a.status = 'approved'
  );
$$;
revoke execute on function public.is_approved() from public, anon;
grant execute on function public.is_approved() to authenticated;

create or replace function public.can_lead_campaigns()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_access a
    where a.user_id = auth.uid() and a.status = 'approved' and a.is_dm
  );
$$;
revoke execute on function public.can_lead_campaigns() from public, anon;
grant execute on function public.can_lead_campaigns() to authenticated;

-- These bypass row level security, so they must check the account themselves.
create or replace function public.is_campaign_dm(target_campaign_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select public.is_approved() and exists(
    select 1 from public.campaigns c
    where c.id = target_campaign_id
      and c.dm_user_id = auth.uid()
  );
$$;

create or replace function public.plays_character(target_pc_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_approved() and exists (
    select 1 from public.pc_assignments a
    where a.pc_id = target_pc_id and a.user_id = auth.uid()
  );
$$;

-- Restrictive: every other policy on the table applies in addition to this one.
-- A new table needs the same policy. user_access.test.sql fails without it.
do $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace
      and c.relkind = 'r' and c.relrowsecurity and c.relname <> 'user_access'
  loop
    execute format('drop policy if exists approved_only on public.%I', t.relname);
    execute format(
      'create policy approved_only on public.%I as restrictive for all to authenticated
         using ((select public.is_approved())) with check ((select public.is_approved()))',
      t.relname);
  end loop;
end$$;

-- The app saves with upsert, which checks this for existing campaigns too. Someone who
-- loses the DM permission keeps the campaigns they lead.
drop policy if exists campaigns_create_dm on public.campaigns;
create policy campaigns_create_dm
  on public.campaigns
  as restrictive
  for insert
  to authenticated
  with check ((select public.can_lead_campaigns()) or public.is_campaign_dm(id));

-- The caller's admin role, or null.
create or replace function public.my_admin_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select a.admin_role from public.user_access a
  where a.user_id = auth.uid() and a.status = 'approved';
$$;
revoke execute on function public.my_admin_role() from public, anon;
grant execute on function public.my_admin_role() to authenticated;

-- All accounts, for admins. Says how many campaigns someone leads, never which.
create or replace function public.list_users()
returns table (
  user_id uuid,
  email text,
  display_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  status text,
  is_dm boolean,
  admin_role text,
  wants_dm boolean,
  campaigns_led bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if public.my_admin_role() is null then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  return query
    select u.id, u.email::text, nullif(trim(u.raw_user_meta_data->>'display_name'), ''),
           u.created_at, u.last_sign_in_at,
           coalesce(a.status, 'pending'), coalesce(a.is_dm, false), a.admin_role,
           coalesce(a.wants_dm, false),
           (select count(*) from public.campaigns c where c.dm_user_id = u.id)
    from auth.users u
    left join public.user_access a on a.user_id = u.id
    order by u.created_at desc, u.id;
end;
$$;
revoke execute on function public.list_users() from public, anon;
grant execute on function public.list_users() to authenticated;

-- Asks for DM permission. An admin decides.
create or replace function public.request_dm()
returns void
language sql
security definer
set search_path = public
as $$
  update public.user_access
  set wants_dm = true
  where user_id = auth.uid() and status <> 'blocked' and not is_dm;
$$;
revoke execute on function public.request_dm() from public, anon;
grant execute on function public.request_dm() to authenticated;

-- Changes an account. Null leaves a value as it is; p_admin_role 'none' removes the role.
--   admin:      approve a waiting account, give DM permission, decline a DM request.
--   site_admin: everything, except their own status and admin role. The caller therefore
--               always remains a site admin, so there is always at least one.
create or replace function public.set_user_access(
  p_user_id uuid,
  p_status text default null,
  p_is_dm boolean default null,
  p_admin_role text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_old public.user_access%rowtype;
begin
  -- One change at a time, so two site admins cannot remove each other at once.
  perform pg_advisory_xact_lock(hashtext('public.set_user_access'));

  v_role := public.my_admin_role();
  if v_role is null then
    raise exception 'not an admin' using errcode = '42501';
  end if;

  insert into public.user_access (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select * into v_old from public.user_access where user_id = p_user_id;

  if p_user_id = auth.uid() and (p_status is not null or p_admin_role is not null) then
    raise exception 'cannot change your own access' using errcode = '42501';
  end if;
  if v_role <> 'site_admin' and (
    p_user_id = auth.uid()
    or p_admin_role is not null
    or (p_status is not null and not (v_old.status = 'pending' and p_status = 'approved'))
    or (p_is_dm is false and v_old.is_dm)
  ) then
    raise exception 'only a site admin can do this' using errcode = '42501';
  end if;

  update public.user_access
  set status = coalesce(p_status, status),
      is_dm = coalesce(p_is_dm, is_dm),
      wants_dm = wants_dm and p_is_dm is null,
      admin_role = case when p_admin_role is null then admin_role else nullif(p_admin_role, 'none') end,
      updated_by = auth.uid(),
      updated_at = now()
  where user_id = p_user_id;
end;
$$;
revoke execute on function public.set_user_access(uuid, text, boolean, text) from public, anon;
grant execute on function public.set_user_access(uuid, text, boolean, text) to authenticated;

-- A valid invite link approves a waiting account as a player. The link is then reserved for
-- that account, so one link lets in one new account. A blocked account stays blocked.
-- Trusts p_user_id, so only the server may run it.
create or replace function public.approve_invited_user(p_context_id uuid, p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_invite public.campaign_invites%rowtype;
begin
  insert into public.user_access (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select status into v_status from public.user_access where user_id = p_user_id for update;
  if v_status <> 'pending' then
    return v_status;
  end if;

  select i.* into v_invite
  from public.invite_contexts x
  join public.campaign_invites i on i.id = x.invite_id
  where x.id = p_context_id and x.user_id = p_user_id and x.expires_at > now()
  for update of i;
  if not found
     or v_invite.role <> 'player' or v_invite.status <> 'pending' or v_invite.expires_at <= now()
     or (v_invite.reserved_for_user_id is not null and v_invite.reserved_for_user_id <> p_user_id)
     or not exists (
       select 1 from public.user_access a
       where a.user_id = v_invite.created_by and a.status = 'approved'
     ) then
    return v_status;
  end if;

  update public.campaign_invites
  set reserved_for_user_id = p_user_id, updated_at = now()
  where id = v_invite.id;
  update public.user_access
  set status = 'approved', updated_by = v_invite.created_by, updated_at = now()
  where user_id = p_user_id;
  return 'approved';
end;
$$;
revoke execute on function public.approve_invited_user(uuid, uuid) from public, anon, authenticated;
grant execute on function public.approve_invited_user(uuid, uuid) to service_role;
