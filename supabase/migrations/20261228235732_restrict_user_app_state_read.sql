-- Applied to production on 2026-12-29. user_app_state is the pre-normalization
-- blob; it still holds unmigrated data and was readable with the public anon key.
do $$
begin
  if to_regclass('public.user_app_state') is null then
    return;
  end if;
  execute 'drop policy if exists "Public read state" on public.user_app_state';
  execute 'drop policy if exists "Own read state" on public.user_app_state';
  execute 'create policy "Own read state" on public.user_app_state
             for select to authenticated using (auth.uid() = user_id)';
end$$;
