-- Attacks players send to the DM, who confirms them before any damage is dealt.
-- A row lives until the DM has handled it. The encounter's own events keep the history.

create table if not exists public.player_attacks (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  pc_id uuid not null references public.pcs(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- From the player's snapshot. Players cannot read encounters, so it is not a key.
  encounter_id uuid not null,
  payload jsonb not null check (pg_column_size(payload) < 4096),
  created_at timestamptz not null default now()
);
create index if not exists player_attacks_campaign_idx
  on public.player_attacks (campaign_id, created_at);

alter table public.player_attacks enable row level security;

drop policy if exists player_attacks_insert_own on public.player_attacks;
create policy player_attacks_insert_own
  on public.player_attacks
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.pc_assignments a
      where a.pc_id = player_attacks.pc_id
        and a.campaign_id = player_attacks.campaign_id
        and a.user_id = auth.uid()
    )
  );

drop policy if exists player_attacks_read_own_or_dm on public.player_attacks;
create policy player_attacks_read_own_or_dm
  on public.player_attacks
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.campaign_members m
      where m.campaign_id = player_attacks.campaign_id
        and m.user_id = auth.uid()
        and m.role = 'dm'
    )
  );

drop policy if exists player_attacks_delete_dm on public.player_attacks;
create policy player_attacks_delete_dm
  on public.player_attacks
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.campaign_members m
      where m.campaign_id = player_attacks.campaign_id
        and m.user_id = auth.uid()
        and m.role = 'dm'
    )
  );

-- No update policy: an attack that is sent cannot be changed.
revoke all on public.player_attacks from anon;
grant select, insert, delete on public.player_attacks to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'player_attacks'
  ) then
    alter publication supabase_realtime add table public.player_attacks;
  end if;
end$$;
