-- Plain SQL test (no pgTAP). Any failed assertion aborts the script.
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/player_attacks.test.sql
--
-- A player sends attacks only as their own character. The DM of that campaign reads and
-- removes them. Nobody else sees them, and nobody can change one.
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
exception when insufficient_privilege or check_violation then
  return true;
end$$;

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000000d1', 'd1@example.test'),
  ('d0000000-0000-4000-8000-0000000000d2', 'd2@example.test'),
  ('a0000000-0000-4000-8000-0000000000a1', 'a1@example.test'),
  ('a0000000-0000-4000-8000-0000000000a2', 'a2@example.test');
update public.user_access set status = 'approved' where user_id in (select id from auth.users where email like '%@example.test');
insert into public.campaigns (id, dm_user_id, name) values
  ('c0000000-0000-4000-8000-0000000000c1', 'd0000000-0000-4000-8000-0000000000d1', 'One'),
  ('c0000000-0000-4000-8000-0000000000c2', 'd0000000-0000-4000-8000-0000000000d2', 'Two');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('c0000000-0000-4000-8000-0000000000c1', 'd0000000-0000-4000-8000-0000000000d1', 'dm'),
  ('c0000000-0000-4000-8000-0000000000c2', 'd0000000-0000-4000-8000-0000000000d2', 'dm'),
  ('c0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-0000000000a1', 'player'),
  ('c0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-0000000000a2', 'player')
on conflict do nothing;
insert into public.pcs (id, campaign_id, name, data, created_by) values
  ('b0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-0000000000c1', 'One', '{}', 'd0000000-0000-4000-8000-0000000000d1');
insert into public.pc_assignments (pc_id, campaign_id, user_id) values
  ('b0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-0000000000a1');

create function pg_temp.send(campaign text, sender text, payload text default '{}') returns text language sql as $$
  select format(
    'insert into public.player_attacks (campaign_id, pc_id, user_id, encounter_id, payload)
     values (%L, %L, %L, gen_random_uuid(), %L)',
    campaign, 'b0000000-0000-4000-8000-0000000000b1', sender, payload);
$$;

set local role authenticated;

do $$
declare
  c1 text := 'c0000000-0000-4000-8000-0000000000c1';
  c2 text := 'c0000000-0000-4000-8000-0000000000c2';
  d1 text := 'd0000000-0000-4000-8000-0000000000d1';
  d2 text := 'd0000000-0000-4000-8000-0000000000d2';
  a1 text := 'a0000000-0000-4000-8000-0000000000a1';
  a2 text := 'a0000000-0000-4000-8000-0000000000a2';
begin
  perform pg_temp.act_as(a1);
  assert not pg_temp.refused(pg_temp.send(c1, a1)), 'a player sends as their own character';
  assert pg_temp.refused(pg_temp.send(c2, a1)), 'not into another campaign';
  assert pg_temp.refused(pg_temp.send(c1, a2)), 'not in someone else''s name';
  assert pg_temp.refused(pg_temp.send(c1, a1,
    (select jsonb_build_object('x', string_agg(gen_random_uuid()::text, '')) from generate_series(1, 400))::text)),
    'not with an oversized payload';
  assert (select count(*) from public.player_attacks) = 1, 'the sender sees it';
  assert pg_temp.refused('update public.player_attacks set payload = ''{"a":1}'''), 'nobody edits it';
  assert pg_temp.refused('delete from public.player_attacks'), 'the player cannot remove it';

  perform pg_temp.act_as(a2);
  assert pg_temp.refused(pg_temp.send(c1, a2)), 'not as another player''s character';
  assert (select count(*) from public.player_attacks) = 0, 'other players do not see it';

  perform pg_temp.act_as(d2);
  assert (select count(*) from public.player_attacks) = 0, 'another DM does not see it';
  assert pg_temp.refused('delete from public.player_attacks'), 'another DM cannot remove it';

  perform pg_temp.act_as(d1);
  assert (select count(*) from public.player_attacks) = 1, 'the DM sees it';
  assert pg_temp.refused('update public.player_attacks set payload = ''{"a":1}'''), 'nor does the DM edit it';
  assert not pg_temp.refused('delete from public.player_attacks'), 'the DM removes it';
end$$;

rollback;
