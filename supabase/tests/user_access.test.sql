-- Plain SQL test (no pgTAP). Any failed assertion aborts the script.
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/user_access.test.sql
--
-- Accounts reach nothing until they are approved, only accounts with DM permission create
-- campaigns, and nobody can raise their own access.
begin;

create function pg_temp.act_as(user_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', user_id, true);
  perform set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
end$$;

create function pg_temp.refused(statement text) returns boolean language plpgsql as $$
declare
  n int;
begin
  execute statement;
  get diagnostics n = row_count;
  return n = 0;
exception when insufficient_privilege then
  return true;
end$$;

-- Runs set_user_access and returns true when it is refused.
create function pg_temp.set_refused(target text, status text, is_dm boolean, admin_role text) returns boolean
language plpgsql as $$
begin
  perform public.set_user_access(target::uuid, status, is_dm, admin_role);
  return false;
exception when insufficient_privilege then
  return true;
end$$;

create function pg_temp.new_campaign(id text, dm text) returns text language sql as $$
  select format('insert into public.campaigns (id, dm_user_id, name) values (%L, %L, ''New'')
    on conflict (id) do update set name = excluded.name', id, dm);
$$;

-- s1 site admin, s2 site admin, m1 admin, d1 DM, p1 waiting player, p2 waiting DM.
insert into auth.users (id, email, raw_user_meta_data) values
  ('50000000-0000-4000-8000-000000000001', 's1@example.test', '{}'),
  ('50000000-0000-4000-8000-000000000002', 's2@example.test', '{}'),
  ('60000000-0000-4000-8000-000000000001', 'm1@example.test', '{}'),
  ('d0000000-0000-4000-8000-000000000001', 'd1@example.test', '{}'),
  ('a0000000-0000-4000-8000-000000000001', 'p1@example.test', '{"display_name":"P1"}'),
  ('a0000000-0000-4000-8000-000000000002', 'p2@example.test',
   '{"wants_dm":true,"is_dm":true,"status":"approved","admin_role":"site_admin"}');

do $$
begin
  assert (select count(*) from public.user_access
          where user_id::text like 'a0000000%' and status = 'pending' and not is_dm and admin_role is null) = 2,
    'sign-up form raised access';
  assert (select wants_dm from public.user_access where user_id = 'a0000000-0000-4000-8000-000000000002'), 'DM request lost';
  assert not (select wants_dm from public.user_access where user_id = 'a0000000-0000-4000-8000-000000000001'), 'player asked for DM';
end$$;

update public.user_access set status = 'approved' where user_id::text not like 'a0000000%';
update public.user_access set admin_role = 'site_admin' where user_id::text like '50000000%';
update public.user_access set admin_role = 'admin' where user_id::text like '60000000%';
update public.user_access set is_dm = true where user_id::text like 'd0000000%';

insert into public.campaigns (id, dm_user_id, name) values
  ('c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'One');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'player');
insert into public.pcs (id, campaign_id, name, data, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Hero', '{}', 'd0000000-0000-4000-8000-000000000001');
insert into public.pc_assignments (pc_id, campaign_id, user_id) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001');

-- A new table must not forget the rule.
do $$
declare
  missing text;
begin
  select string_agg(c.relname, ', ') into missing
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'user_access'
    and not (c.relrowsecurity and exists (
      select 1 from pg_policy p
      where p.polrelid = c.oid and p.polname = 'approved_only' and not p.polpermissive and p.polcmd = '*'));
  assert missing is null, 'no approved_only policy on: ' || missing;
end$$;

set local role authenticated;

do $$
declare
  s1 text := '50000000-0000-4000-8000-000000000001';
  s2 text := '50000000-0000-4000-8000-000000000002';
  m1 text := '60000000-0000-4000-8000-000000000001';
  d1 text := 'd0000000-0000-4000-8000-000000000001';
  p1 text := 'a0000000-0000-4000-8000-000000000001';
  p2 text := 'a0000000-0000-4000-8000-000000000002';
  c1 text := 'c0000000-0000-4000-8000-000000000001';
  c2 text := 'c0000000-0000-4000-8000-000000000002';
  c3 text := 'c0000000-0000-4000-8000-000000000003';
  someone text;
begin
  -- Waiting: a member with a character still reaches nothing.
  perform pg_temp.act_as(p1);
  assert (select count(*) from public.campaigns) = 0, 'waiting: campaign';
  assert (select count(*) from public.pcs) = 0, 'waiting: character';
  assert not public.plays_character('b0000000-0000-4000-8000-000000000001'), 'waiting: plays';
  assert pg_temp.refused(pg_temp.new_campaign(c2, p1)), 'waiting: created a campaign';
  assert (select count(*) from public.user_access) = 1, 'sees the access of others';

  -- Nobody but an admin changes access, and nobody through the table.
  foreach someone in array array[p1, d1, m1, s1] loop
    perform pg_temp.act_as(someone);
    assert pg_temp.refused('update public.user_access set status = ''approved'', is_dm = true, admin_role = ''site_admin'''), 'wrote to the table';
    assert pg_temp.refused('delete from public.user_access'), 'deleted a row';
  end loop;
  foreach someone in array array[p1, d1] loop
    perform pg_temp.act_as(someone);
    assert pg_temp.refused('select * from public.list_users()'), 'listed users';
    assert pg_temp.set_refused(someone, null, true, null), 'gave themselves DM';
    assert pg_temp.set_refused(someone, 'approved', null, null), 'approved themselves';
    assert pg_temp.set_refused(someone, null, null, 'admin'), 'became admin';
  end loop;

  -- Admin: approves and gives DM, nothing more.
  perform pg_temp.act_as(m1);
  assert (select count(*) from public.list_users() where email like '%@example.test') = 6, 'admin: list';
  assert (select campaigns_led from public.list_users() where user_id = d1::uuid) = 1, 'admin: led';
  assert (select count(*) from public.campaigns) = 0, 'admin reads campaigns';
  assert pg_temp.set_refused(m1, null, true, null), 'admin: own DM';
  assert pg_temp.set_refused(m1, null, null, 'site_admin'), 'admin: own role';
  assert pg_temp.set_refused(p1, null, null, 'admin'), 'admin: made an admin';
  assert pg_temp.set_refused(p1, 'blocked', null, null), 'admin: blocked';
  assert pg_temp.set_refused(d1, null, false, null), 'admin: removed DM';
  assert pg_temp.set_refused(s1, 'blocked', null, null), 'admin: blocked a site admin';
  assert not pg_temp.set_refused(p1, 'approved', false, null), 'admin: approve player';
  assert not pg_temp.set_refused(p2, 'approved', true, null), 'admin: approve DM';

  -- Approved player: own campaign and character, but no new campaigns.
  perform pg_temp.act_as(p1);
  assert (select count(*) from public.campaigns) = 1 and (select count(*) from public.pcs) = 1, 'player: access';
  assert pg_temp.refused(pg_temp.new_campaign(c2, p1)), 'player: created a campaign';
  perform public.request_dm();
  assert (select wants_dm and not is_dm from public.user_access), 'player: request';
  assert pg_temp.refused(pg_temp.new_campaign(c2, p1)), 'player: a request was enough';
  perform pg_temp.act_as(m1);
  assert not pg_temp.set_refused(p1, null, false, null), 'admin: decline';
  perform pg_temp.act_as(p1);
  assert (select not wants_dm and not is_dm from public.user_access), 'player: declined';

  -- Approved DM: creates campaigns, and no access to those of others.
  perform pg_temp.act_as(p2);
  assert not pg_temp.refused(pg_temp.new_campaign(c2, p2)), 'DM: create';
  assert (select array_agg(id::text) from public.campaigns) = array[c2], 'DM: reads other campaigns';

  -- Site admin: removes DM. The campaigns stay, and saving them still works.
  perform pg_temp.act_as(s1);
  assert not pg_temp.set_refused(p2, null, false, null), 'site admin: remove DM';
  perform pg_temp.act_as(p2);
  assert not pg_temp.refused(pg_temp.new_campaign(c2, p2)), 'former DM: save existing';
  assert pg_temp.refused(pg_temp.new_campaign(c3, p2)), 'former DM: create';

  -- A blocked DM loses everything, also through functions that bypass row level security.
  perform pg_temp.act_as(s1);
  assert not pg_temp.set_refused(d1, 'blocked', null, null), 'site admin: block';
  perform pg_temp.act_as(d1);
  assert (select count(*) from public.campaigns) = 0, 'blocked: campaign';
  assert not public.is_campaign_dm(c1::uuid), 'blocked: is DM';
  assert (select count(*) from public.list_campaign_players(c1::uuid)) = 0, 'blocked: players';
  assert pg_temp.refused(pg_temp.new_campaign(c3, d1)), 'blocked: create';

  -- Site admins: not their own role or status. A demoted or blocked one has no power.
  perform pg_temp.act_as(s1);
  assert pg_temp.set_refused(s1, null, null, 'none'), 'site admin: demoted themselves';
  assert pg_temp.set_refused(s1, 'blocked', null, null), 'site admin: blocked themselves';
  assert not pg_temp.set_refused(s2, null, null, 'none'), 'site admin: demote another';
  perform pg_temp.act_as(s2);
  assert pg_temp.set_refused(s1, null, null, 'none'), 'demoted site admin still has power';
  perform pg_temp.act_as(s1);
  assert not pg_temp.set_refused(m1, 'blocked', null, null), 'site admin: block admin';
  perform pg_temp.act_as(m1);
  assert pg_temp.refused('select * from public.list_users()'), 'blocked admin lists users';
end$$;

reset role;

-- Invite links approve new players. d1 is blocked, so p2 leads the campaign with valid links.
insert into auth.users (id, email) values
  ('e0000000-0000-4000-8000-000000000001', 'i1@example.test'),
  ('e0000000-0000-4000-8000-000000000002', 'i2@example.test');
insert into public.campaign_invites (id, campaign_id, role, token, expires_at, created_by) values
  ('10000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'player', 'u1', now() + interval '1 day', 'a0000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 'player', 'u2', now() - interval '1 day', 'a0000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'player', 'u3', now() + interval '1 day', 'd0000000-0000-4000-8000-000000000001');
insert into public.invite_contexts (id, public_id, invite_id, user_id, expires_at) values
  ('20000000-0000-4000-8000-000000000001', 'u1', '10000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000002', 'u2', '10000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000003', 'u3', '10000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000004', 'u4', '10000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000005', 'u5', '10000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', now() + interval '1 hour');

do $$
declare
  fn text := 'public.approve_invited_user(uuid, uuid)';
  i1 uuid := 'e0000000-0000-4000-8000-000000000001';
  i2 uuid := 'e0000000-0000-4000-8000-000000000002';
  d1 uuid := 'd0000000-0000-4000-8000-000000000001';
  x text := '20000000-0000-4000-8000-00000000000';
begin
  assert not has_function_privilege('anon', fn, 'execute'), 'anon approves';
  assert not has_function_privilege('authenticated', fn, 'execute'), 'users approve themselves';
  assert not has_function_privilege('anon', 'public.set_user_access(uuid, text, boolean, text)', 'execute'), 'anon sets access';

  assert public.approve_invited_user((x || 2)::uuid, i1) = 'pending', 'expired link';
  assert public.approve_invited_user((x || 3)::uuid, i1) = 'pending', 'link from a blocked DM';
  assert public.approve_invited_user((x || 4)::uuid, i1) = 'pending', 'visit of another user';
  assert public.approve_invited_user((x || 1)::uuid, i1) = 'approved', 'valid link';
  assert (select not is_dm and admin_role is null from public.user_access where user_id = i1), 'more than a player';
  assert public.approve_invited_user((x || 1)::uuid, i1) = 'approved', 'same user again';
  assert public.approve_invited_user((x || 4)::uuid, i2) = 'pending', 'one link let in two accounts';
  assert public.approve_invited_user((x || 5)::uuid, d1) = 'blocked', 'link unblocked an account';
end$$;

rollback;
