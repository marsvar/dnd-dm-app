-- Plain SQL test (no pgTAP). Any failed assertion aborts the script.
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/player_read_access.test.sql
begin;

create function pg_temp.act_as(user_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', user_id, true);
  perform set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
end$$;

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'd01@example.test'),
  ('d0000000-0000-4000-8000-000000000002', 'd02@example.test'),
  ('a0000000-0000-4000-8000-000000000001', 'a01@example.test'),
  ('a0000000-0000-4000-8000-000000000002', 'a02@example.test');
update public.user_access set status = 'approved' where user_id in (select id from auth.users where email like '%@example.test');
-- Users: d1 runs the campaign, d2 is a co-DM, a1 and a2 play, e1 is an outsider.
insert into public.campaigns (id, dm_user_id, name) values
  ('c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Read test');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', 'dm'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'player'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'player');
insert into public.pcs (id, campaign_id, name, data, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Own', '{}', 'd0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Free', '{"race":"Elf","level":3,"notes":"secret"}', 'd0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Also free', '{}', 'd0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Not in party', '{}', 'd0000000-0000-4000-8000-000000000001');
insert into public.pc_assignments (pc_id, campaign_id, user_id) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001');
insert into public.encounters (id, campaign_id, name, status) values
  ('f0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Ambush', 'active');
insert into public.encounter_participants (encounter_id, kind, name) values
  ('f0000000-0000-4000-8000-000000000001', 'monster', 'Ghoul');
insert into public.encounter_events (encounter_id, event) values
  ('f0000000-0000-4000-8000-000000000001', '{"t":"COMBAT_STARTED"}');
insert into public.notes (campaign_id, title, body) values
  ('c0000000-0000-4000-8000-000000000001', 'Plot', 'secret');
insert into public.log_entries (campaign_id, text) values
  ('c0000000-0000-4000-8000-000000000001', 'secret');

set local role authenticated;

-- Both kinds of DM read everything.
do $$
declare
  dm text;
begin
  foreach dm in array array['d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002'] loop
    perform pg_temp.act_as(dm);
    assert (select count(*) from public.notes) = 1, 'dm: notes';
    assert (select count(*) from public.log_entries) = 1, 'dm: log';
    assert (select count(*) from public.encounters) = 1, 'dm: encounters';
    assert (select count(*) from public.encounter_events) = 1, 'dm: events';
    assert (select count(*) from public.encounter_participants) = 1, 'dm: participants';
    assert (select count(*) from public.pcs) = 4, 'dm: pcs';
    assert (select count(*) from public.pc_assignments) = 3, 'dm: assignments';
  end loop;
end$$;

-- A player reads the campaign and their own character, nothing else.
do $$
begin
  perform pg_temp.act_as('a0000000-0000-4000-8000-000000000001');
  assert (select count(*) from public.campaigns) = 1, 'player: campaign';
  assert (select count(*) from public.notes) = 0, 'player reads notes';
  assert (select count(*) from public.log_entries) = 0, 'player reads log';
  assert (select count(*) from public.encounters) = 0, 'player reads encounters';
  assert (select count(*) from public.encounter_events) = 0, 'player reads events';
  assert (select count(*) from public.encounter_participants) = 0, 'player reads participants';
  assert (select array_agg(name) from public.pcs) = array['Own'], 'player reads other characters';
  assert (select count(*) from public.pc_assignments) = 1, 'player reads other assignments';

  update public.pcs set data = '{"currentHp":3}' where name = 'Own';
  assert found, 'player cannot save own character';
end$$;

reset role;
do $$
begin
  assert not has_function_privilege('anon', 'public.plays_character(uuid)', 'execute'), 'anon can check';
end$$;

rollback;
