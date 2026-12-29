-- Copy data saved before March 2026 (user_app_state) into the normalized tables.
--
-- Everything goes to the account that owns it and keeps its id. Existing rows are
-- never changed. Bundled samples (non-UUID ids) and empty campaigns are skipped.
-- user_app_state itself is left alone.
do $$
declare
  is_uuid constant text := '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$';
begin
  if to_regclass('public.user_app_state') is null then
    return;
  end if;

  insert into public.campaigns (id, dm_user_id, name, description, created_at)
  select (c->>'id')::uuid, u.user_id, c->>'name', c->>'description', (c->>'createdAt')::timestamptz
  from public.user_app_state u, jsonb_array_elements(u.state->'campaigns') c
  where c->>'id' ~ is_uuid
    and (
      exists (select 1 from jsonb_array_elements(u.state->'campaignMembers') m where m->>'campaignId' = c->>'id')
      or exists (select 1 from jsonb_array_elements(u.state->'encounters') e where e->>'campaignId' = c->>'id')
    )
  on conflict (id) do nothing;

  insert into public.pcs (id, campaign_id, name, data, created_by)
  select distinct on (p->>'id') (p->>'id')::uuid, c.id, p->>'name', p, u.user_id
  from public.user_app_state u
  cross join jsonb_array_elements(u.state->'pcs') p
  join jsonb_array_elements(u.state->'campaignMembers') m on m->>'pcId' = p->>'id'
  join public.campaigns c on c.id::text = m->>'campaignId' and c.dm_user_id = u.user_id
  where p->>'id' ~ is_uuid
  on conflict (id) do nothing;

  insert into public.pc_assignments (pc_id, user_id, campaign_id)
  select p.id, u.user_id, p.campaign_id
  from public.user_app_state u
  cross join jsonb_array_elements(u.state->'campaignMembers') m
  join public.pcs p on p.id::text = m->>'pcId'
    and p.campaign_id::text = m->>'campaignId'
    and p.created_by = u.user_id
  on conflict (pc_id) do nothing;

  -- Events only go into encounters added here, so an encounter that already
  -- exists in the cloud cannot end up with a mix of two event logs.
  with added as (
    insert into public.encounters (id, campaign_id, name, location, status, baseline)
    select (e->>'id')::uuid, c.id, e->>'name', e->>'location',
      (case
        when e->>'status' = 'completed' then 'completed'
        when (e->>'isRunning')::boolean then 'active'
        else 'planned'
      end)::public.encounter_status,
      e->'eventLogBase'
    from public.user_app_state u
    cross join jsonb_array_elements(u.state->'encounters') e
    join public.campaigns c on c.id::text = e->>'campaignId' and c.dm_user_id = u.user_id
    where e->>'id' ~ is_uuid and jsonb_typeof(e->'eventLogBase') = 'object'
    on conflict (id) do nothing
    returning id
  )
  insert into public.encounter_events (id, encounter_id, event, seq, created_at)
  select (ev.event->>'id')::uuid, a.id, ev.event, (ev.n - 1)::integer, (ev.event->>'at')::timestamptz
  from public.user_app_state u
  cross join jsonb_array_elements(u.state->'encounters') e
  join added a on a.id::text = e->>'id'
  cross join jsonb_array_elements(e->'eventLog') with ordinality ev(event, n);

  insert into public.notes (id, campaign_id, title, body, tags, created_at)
  select (n->>'id')::uuid, c.id, n->>'title', n->>'body',
    array(select jsonb_array_elements_text(n->'tags')), (n->>'createdAt')::timestamptz
  from public.user_app_state u
  cross join jsonb_array_elements(u.state->'notes') n
  join public.campaigns c on c.id::text = n->>'campaignId' and c.dm_user_id = u.user_id
  where n->>'id' ~ is_uuid
  on conflict (id) do nothing;

  insert into public.log_entries (id, campaign_id, encounter_id, text, timestamp, source)
  select (l->>'id')::uuid, c.id, e.id, l->>'text', (l->>'timestamp')::timestamptz,
    coalesce(l->>'source', 'manual')
  from public.user_app_state u
  cross join jsonb_array_elements(u.state->'log') l
  join public.campaigns c on c.id::text = l->>'campaignId' and c.dm_user_id = u.user_id
  left join public.encounters e on e.id::text = l->>'encounterId' and e.campaign_id = c.id
  where l->>'id' ~ is_uuid
  on conflict (id) do nothing;
end;
$$;
