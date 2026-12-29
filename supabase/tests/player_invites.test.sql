-- Plain SQL test (no pgTAP). Any failed assertion aborts the script.
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/player_invites.test.sql
begin;

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'd01@example.test'),
  ('a0000000-0000-4000-8000-000000000001', 'a01@example.test'),
  ('a0000000-0000-4000-8000-000000000002', 'a02@example.test');
update public.user_access set status = 'approved' where user_id in (select id from auth.users where email like '%@example.test');
insert into public.campaigns (id, dm_user_id, name) values
  ('c0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Invite test');
insert into public.campaign_invites (id, campaign_id, role, token, expires_at, created_by) values
  ('10000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'player',
   'invite-test-token', now() + interval '1 day', 'd0000000-0000-4000-8000-000000000001');
insert into public.invite_contexts (id, public_id, invite_id, expires_at) values
  ('20000000-0000-4000-8000-000000000001', 'invite-test-1', '10000000-0000-4000-8000-000000000001', now() + interval '30 minutes'),
  ('20000000-0000-4000-8000-000000000002', 'invite-test-2', '10000000-0000-4000-8000-000000000001', now() + interval '30 minutes');

do $$
declare
  fn text := 'public.create_invite_pc(text, uuid, jsonb, uuid, uuid, uuid, boolean)';
  player uuid := 'a0000000-0000-4000-8000-000000000001';
  other uuid := 'a0000000-0000-4000-8000-000000000002';
  camp uuid := 'c0000000-0000-4000-8000-000000000001';
  action uuid := gen_random_uuid();
  first record;
  again record;
begin
  -- Only the server may act on behalf of a user id.
  assert not has_function_privilege('anon', fn, 'execute'), 'anon can run create_invite_pc';
  assert not has_function_privilege('authenticated', fn, 'execute'), 'authenticated can run create_invite_pc';
  assert has_function_privilege('service_role', fn, 'execute'), 'service_role cannot run create_invite_pc';

  select * into first from public.create_invite_pc('invite', action, '{"name":"Val"}', player,
    '20000000-0000-4000-8000-000000000001');
  assert first.status = 'completed', 'invite pc: ' || first.status;
  assert exists (select 1 from public.campaign_members where campaign_id = camp and user_id = player and role = 'player'), 'player not a member';
  assert exists (select 1 from public.pc_assignments where pc_id = first.pc_id and user_id = player), 'pc not assigned';

  -- Retrying the same action must not create a second character.
  select * into again from public.create_invite_pc('invite', action, '{"name":"Val"}', player,
    '20000000-0000-4000-8000-000000000001');
  assert again.pc_id = first.pc_id, 'retry created another pc';
  assert (select count(*) from public.pcs where campaign_id = camp) = 1, 'duplicate pc';

  -- A link belongs to the first player who uses it.
  select * into again from public.create_invite_pc('invite', gen_random_uuid(), '{"name":"X"}', other,
    '20000000-0000-4000-8000-000000000002');
  assert again.status = 'invite_reserved', 'link reused: ' || again.status;

  -- Members can add another character without an invite.
  select * into again from public.create_invite_pc('normal', gen_random_uuid(), '{"name":"Two"}', player, null, camp);
  assert again.status = 'completed', 'normal pc: ' || again.status;
end$$;

-- Live view: the DM writes, members read, everyone else sees nothing.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"d0000000-0000-4000-8000-000000000001"}', true);
insert into public.campaign_player_view (campaign_id, payload)
values ('c0000000-0000-4000-8000-000000000001', '{"party":[]}');

select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001"}', true);
do $$
declare changed int;
begin
  assert (select count(*) from public.campaign_player_view) = 1, 'player cannot read live view';
  update public.campaign_player_view set payload = '{}';
  get diagnostics changed = row_count;
  assert changed = 0, 'player can write live view';
end$$;

select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002"}', true);
do $$
begin
  assert (select count(*) from public.campaign_player_view) = 0, 'outsider can read live view';
end$$;

rollback;
