-- Plain SQL test (no pgTAP). Any failed assertion aborts the script.
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/character_assignment.test.sql
--
-- A character can be opened by the DM and the player who has it now, and by nobody
-- else, through every way it can change hands.
begin;

create function pg_temp.act_as(user_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', user_id, true);
  perform set_config('request.jwt.claims', json_build_object('sub', user_id)::text, true);
end$$;

-- Who can open a character: reads it, saves to it, and sees the assignment.
create function pg_temp.can_open(target uuid, user_id text) returns boolean language plpgsql as $$
declare
  can_read boolean;
  can_write boolean;
begin
  perform pg_temp.act_as(user_id);
  can_read := exists (select 1 from public.pcs where id = target);
  update public.pcs set data = data where id = target;
  can_write := found;
  assert can_read = can_write, 'read and write differ';
  return can_read;
end$$;

-- Runs a statement and returns true when row level security or a key refuses it.
create function pg_temp.refused(statement text) returns boolean language plpgsql as $$
declare
  n int;
begin
  execute statement;
  get diagnostics n = row_count;
  return n = 0;
exception when insufficient_privilege or foreign_key_violation or unique_violation then
  return true;
end$$;

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'd01@example.test'),
  ('d0000000-0000-4000-8000-000000000002', 'd02@example.test'),
  ('a0000000-0000-4000-8000-000000000001', 'a01@example.test'),
  ('a0000000-0000-4000-8000-000000000002', 'a02@example.test'),
  ('a0000000-0000-4000-8000-000000000003', 'a03@example.test'),
  ('a0000000-0000-4000-8000-000000000004', 'a04@example.test');
update public.user_access set status = 'approved' where user_id in (select id from auth.users where email like '%@example.test');
-- d1 leads c1. a1 and a2 play in it. d2 leads c2, and a1 is not in it.
-- a3 has an invite and no membership yet.
insert into public.campaigns (id, dm_user_id, name) values
  ('c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'One'),
  ('c0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000002', 'Two');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'player'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'player'),
  ('c0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'player');
-- b1 was made by the player a1, b2 by the DM.
insert into public.pcs (id, campaign_id, name, data, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Made by a1', '{}', 'a0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Made by DM', '{}', 'd0000000-0000-4000-8000-000000000001');
insert into public.pc_assignments (pc_id, campaign_id, user_id) values
  ('b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001');

set local role authenticated;

do $$
declare
  dm text := 'd0000000-0000-4000-8000-000000000001';
  other_dm text := 'd0000000-0000-4000-8000-000000000002';
  a1 text := 'a0000000-0000-4000-8000-000000000001';
  a2 text := 'a0000000-0000-4000-8000-000000000002';
  a4 text := 'a0000000-0000-4000-8000-000000000004';
  c1 uuid := 'c0000000-0000-4000-8000-000000000001';
  b1 uuid := 'b0000000-0000-4000-8000-000000000001';
  b2 uuid := 'b0000000-0000-4000-8000-000000000002';
  join_as_player text := 'insert into public.campaign_members (campaign_id, user_id, role) values (%L, %L, ''player'') on conflict (campaign_id, user_id) do nothing';
  steal text := 'insert into public.pc_assignments (pc_id, campaign_id, user_id) values (%L, %L, %L)';
begin
  assert pg_temp.can_open(b1, a1) and pg_temp.can_open(b1, dm), 'start: player and DM';
  assert not pg_temp.can_open(b1, a2), 'start: another player';
  assert not pg_temp.can_open(b1, other_dm), 'start: another DM';
  assert not pg_temp.can_open(b2, a1), 'start: unassigned character';

  -- Players cannot move characters themselves.
  perform pg_temp.act_as(a2);
  assert pg_temp.refused(format('update public.pc_assignments set user_id = %L where pc_id = %L', a2, b1)), 'player took a character';
  assert pg_temp.refused(format('delete from public.pc_assignments where pc_id = %L', b1)), 'player removed an assignment';
  assert pg_temp.refused(format(steal, b2, c1, a2)), 'player took an unassigned character';
  assert pg_temp.refused(format('insert into public.campaign_members (campaign_id, user_id, role) values (%L, %L, ''dm'')', c1, a2)), 'player added a DM';
  assert pg_temp.refused(format('update public.campaign_members set role = ''dm'' where user_id = %L', a2)), 'player became DM';

  -- Switch: the DM gives a1's own creation to a2. a1 loses it at once.
  perform pg_temp.act_as(dm);
  insert into public.pc_assignments (pc_id, campaign_id, user_id) values (b1, c1, a2::uuid)
    on conflict (pc_id) do update set user_id = excluded.user_id, campaign_id = excluded.campaign_id;
  assert pg_temp.can_open(b1, a2) and pg_temp.can_open(b1, dm), 'switch: new player and DM';
  assert not pg_temp.can_open(b1, a1), 'switch: the creator can still open it';

  -- Take back: only the DM is left.
  perform pg_temp.act_as(dm);
  update public.pc_assignments set user_id = dm::uuid where pc_id = b1;
  assert not pg_temp.can_open(b1, a1) and not pg_temp.can_open(b1, a2), 'take back: a player can open it';
  assert pg_temp.can_open(b1, dm), 'take back: DM';

  -- Out of the party: the creator must not be able to assign it back.
  perform pg_temp.act_as(dm);
  delete from public.pc_assignments where pc_id = b1;
  assert not pg_temp.can_open(b1, a1), 'out of party: the creator can open it';
  perform pg_temp.act_as(a1);
  assert pg_temp.refused(format(steal, b1, c1, a1)), 'the creator took it back';
  assert not pg_temp.can_open(b1, a1), 'the creator got it back';

  -- A DM can only hand characters to members, and has no power in other campaigns.
  perform pg_temp.act_as(dm);
  assert pg_temp.refused(format(steal, b1, c1, 'e0000000-0000-4000-8000-000000000001')), 'assigned to an outsider';
  perform pg_temp.act_as(other_dm);
  assert pg_temp.refused(format(steal, b1, c1, other_dm)), 'another DM took it';

  -- Only the DM sees who the players are.
  perform pg_temp.act_as(dm);
  assert (select count(*) from public.list_campaign_players(c1)) = 2, 'dm: players';
  assert (select count(*) from public.list_campaign_players('c0000000-0000-4000-8000-000000000002')) = 0, 'player in c2 lists players';
  perform pg_temp.act_as(a1);
  assert (select count(*) from public.list_campaign_players(c1)) = 0, 'player lists players';

  -- A DM adds an account to their own campaign and hands it a character, without an invite.
  perform pg_temp.act_as(other_dm);
  assert pg_temp.refused(format(join_as_player, c1, a4)), 'another DM added a player';
  perform pg_temp.act_as(a4);
  assert pg_temp.refused(format(join_as_player, c1, a4)), 'an account added itself';
  perform pg_temp.act_as(dm);
  assert not pg_temp.refused(format(join_as_player, c1, a4)), 'dm: add a player';
  assert not pg_temp.refused(format(steal, b1, c1, a4)), 'dm: give the added player a character';
  assert pg_temp.can_open(b1, a4) and not pg_temp.can_open(b2, a4), 'added player: only their character';
end$$;

reset role;

-- Invites that carry a character.
insert into public.campaign_invites (id, campaign_id, role, token, expires_at, created_by, pc_id) values
  ('10000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'player', 't1', now() + interval '1 day', 'd0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'player', 't2', now() + interval '1 day', 'd0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002'),
  -- Forged: a DM points an invite in their own campaign at someone else's character.
  ('10000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000002', 'player', 't3', now() + interval '1 day', 'd0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'player', 't4', now() - interval '1 day', 'd0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
insert into public.invite_contexts (id, public_id, invite_id, user_id, expires_at) values
  ('20000000-0000-4000-8000-000000000001', 'x1', '10000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000002', 'x2', '10000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000003', 'x3', '10000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000004', 'x4', '10000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000005', 'x5', '10000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', now() + interval '1 hour'),
  ('20000000-0000-4000-8000-000000000006', 'x6', '10000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', now() + interval '1 hour');

create function pg_temp.accept(n int, player int, who text default 'a') returns text language sql as $$
  select status from public.accept_character_invite(
    ('20000000-0000-4000-8000-00000000000' || n)::uuid,
    (who || '0000000-0000-4000-8000-00000000000' || player)::uuid);
$$;

do $$
declare
  fn text := 'public.accept_character_invite(uuid, uuid)';
  c1 uuid := 'c0000000-0000-4000-8000-000000000001';
  b2 uuid := 'b0000000-0000-4000-8000-000000000002';
  dm uuid := 'd0000000-0000-4000-8000-000000000001';
  a3 uuid := 'a0000000-0000-4000-8000-000000000003';
begin
  assert not has_function_privilege('anon', fn, 'execute'), 'anon can accept';
  assert not has_function_privilege('authenticated', fn, 'execute'), 'authenticated can accept';
  assert not has_function_privilege('anon', 'public.list_campaign_players(uuid)', 'execute'), 'anon can list players';
  assert to_regprocedure('public.claim_character(uuid, text)') is null, 'PIN still works';

  assert pg_temp.accept(1, 2) = 'context_bound', 'used someone else''s visit';
  assert pg_temp.accept(3, 2) = 'character_taken', 'forged invite worked';
  assert pg_temp.accept(4, 2) = 'invite_invalid', 'expired invite worked';
  assert pg_temp.accept(5, 1, 'd') = 'own_campaign', 'DM accepted their own invite';
  assert not exists (select 1 from public.campaign_members where user_id = a3), 'joined too early';

  assert pg_temp.accept(1, 3) = 'completed', 'accept';
  assert exists (select 1 from public.campaign_members where campaign_id = c1 and user_id = a3 and role = 'player'), 'not a member';
  assert (select user_id from public.pc_assignments where pc_id = b2) = a3, 'not assigned';
  assert pg_temp.accept(1, 3) = 'completed', 'retry';
  assert pg_temp.accept(6, 2) = 'invite_reserved', 'link worked twice';
  assert pg_temp.accept(2, 2) = 'character_taken', 'second link took the character';

  -- The DM takes it back. The old link must not return it.
  update public.pc_assignments set user_id = dm where pc_id = b2;
  assert pg_temp.accept(1, 3) = 'character_taken', 'old link gave the character back';
  assert (select user_id from public.pc_assignments where pc_id = b2) = dm, 'DM lost the character';
end$$;

rollback;
