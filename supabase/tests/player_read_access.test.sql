-- Plain SQL test (no pgTAP). Any failed assertion aborts the script.
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/player_read_access.test.sql
begin;

create function pg_temp.act_as(user_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', user_id, true);
  perform set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
end$$;

-- Users: d1 runs the campaign, d2 is a co-DM, a1 and a2 play, e1 is an outsider.
insert into public.campaigns (id, dm_user_id, name) values
  ('c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Read test');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', 'dm'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'player'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'player');
insert into public.pcs (id, campaign_id, name, data, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Own', '{"pin":"1111"}', 'd0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Free', '{"pin":"2222","race":"Elf","level":3,"notes":"secret"}', 'd0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'No pin', '{"pin":""}', 'd0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Not in party', '{"pin":"4444"}', 'd0000000-0000-4000-8000-000000000001');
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
    assert (select count(*) from public.list_open_characters()) = 0, 'dm: open characters';
  end loop;
end$$;

-- A player reads the campaign and their own character, nothing else.
do $$
declare
  open record;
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

  -- Party characters nobody plays yet are listed without their sheet or PIN.
  assert (select array_agg(name order by name) from public.list_open_characters()) = array['Free', 'No pin'], 'open list';
  select * into open from public.list_open_characters() where name = 'Free';
  assert open.has_pin and open.race = 'Elf' and open.level = '3', 'open details';
  assert to_jsonb(open)::text !~ '2222|secret', 'open list leaks the sheet';
end$$;

-- The PIN is checked in the database, and only for a character nobody plays.
do $$
declare
  own uuid := 'b0000000-0000-4000-8000-000000000001';
  free uuid := 'b0000000-0000-4000-8000-000000000002';
  no_pin uuid := 'b0000000-0000-4000-8000-000000000003';
begin
  perform pg_temp.act_as('e0000000-0000-4000-8000-000000000001');
  assert (select count(*) from public.list_open_characters()) = 0, 'outsider sees characters';
  assert not public.claim_character(free, '2222'), 'outsider claimed a character';

  perform pg_temp.act_as('a0000000-0000-4000-8000-000000000002');
  assert not public.claim_character(free, '9999'), 'wrong pin accepted';
  assert not public.claim_character(no_pin, ''), 'empty pin accepted';
  assert not public.claim_character(no_pin, null), 'null pin accepted';
  assert not public.claim_character(own, '1111'), 'took over another player''s character';
  assert public.claim_character(free, '2222'), 'right pin refused';
  assert (select array_agg(name) from public.pcs) = array['Free'], 'claimed character not readable';
  update public.pcs set data = '{"currentHp":3}' where id = free;
  assert found, 'claimed character not writable';

  perform pg_temp.act_as('a0000000-0000-4000-8000-000000000001');
  assert not public.claim_character(free, '2222'), 'claimed twice';
  assert (select array_agg(name) from public.list_open_characters()) = array['No pin'], 'claimed still listed';
end$$;

-- A player can still add a character and assign it to themselves.
do $$
begin
  perform pg_temp.act_as('a0000000-0000-4000-8000-000000000001');
  insert into public.pcs (id, campaign_id, name, created_by) values
    ('b0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'New', 'a0000000-0000-4000-8000-000000000001');
  insert into public.pc_assignments (pc_id, campaign_id, user_id) values
    ('b0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001');
  assert (select count(*) from public.pcs) = 2, 'own new character';
end$$;

reset role;
do $$
begin
  assert not has_function_privilege('anon', 'public.list_open_characters()', 'execute'), 'anon can list';
  assert not has_function_privilege('anon', 'public.claim_character(uuid, text)', 'execute'), 'anon can claim';
  assert not has_function_privilege('anon', 'public.plays_character(uuid)', 'execute'), 'anon can check';
end$$;

rollback;
