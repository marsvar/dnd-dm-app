# Supabase SQL tests

These tests use pgTAP and assume Supabase roles (`authenticated`, `anon`) are present.

Run against a local Supabase/Postgres database with all migrations applied:

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/rls_user_management_persistence.test.sql
```

`player_invites.test.sql`, `player_read_access.test.sql`, `character_assignment.test.sql`, `player_attacks.test.sql` and `user_access.test.sql` need no pgTAP. Run them on a local database with all migrations applied:

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/player_invites.test.sql \
  -f supabase/tests/player_read_access.test.sql \
  -f supabase/tests/character_assignment.test.sql \
  -f supabase/tests/player_attacks.test.sql \
  -f supabase/tests/user_access.test.sql
```

## The first site admin

Accounts are approved and given roles on `/admin/users`, which needs a site admin. Set the first one by hand in the SQL editor:

```sql
update public.user_access set status = 'approved', admin_role = 'site_admin'
where user_id = (select id from auth.users where email = 'you@example.com');
```
