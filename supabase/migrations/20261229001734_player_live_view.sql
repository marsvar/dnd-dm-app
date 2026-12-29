-- Player invites and live view. Run after 20260327_invite_contexts.sql.

-- These trust a user id passed by the caller, so only the server may run them.
revoke execute on function public.create_invite_pc(text, uuid, jsonb, uuid, uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.create_invite_pc(text, uuid, jsonb, uuid, uuid, uuid, boolean)
  to service_role;
revoke execute on function public.has_unassigned_pcs(uuid) from public, anon, authenticated;
grant execute on function public.has_unassigned_pcs(uuid) to service_role;

-- One player-facing snapshot per campaign, written by the DM's browser.
create table if not exists public.campaign_player_view (
  campaign_id uuid primary key references public.campaigns(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.campaign_player_view enable row level security;

drop policy if exists campaign_player_view_read_members on public.campaign_player_view;
create policy campaign_player_view_read_members
  on public.campaign_player_view
  for select
  to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = campaign_player_view.campaign_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists campaign_player_view_write_dm on public.campaign_player_view;
create policy campaign_player_view_write_dm
  on public.campaign_player_view
  for all
  to authenticated
  using (public.is_campaign_dm(campaign_id))
  with check (public.is_campaign_dm(campaign_id));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'campaign_player_view'
  ) then
    alter publication supabase_realtime add table public.campaign_player_view;
  end if;
end$$;
