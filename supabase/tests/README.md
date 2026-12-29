# Supabase SQL tests

These tests use pgTAP and assume Supabase roles (`authenticated`, `anon`) are present.

Run against a local Supabase/Postgres database with all migrations applied:

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/rls_user_management_persistence.test.sql
```

`player_invites.test.sql` and `player_read_access.test.sql` need no pgTAP. Run them on a local database with all migrations applied:

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/player_invites.test.sql \
  -f supabase/tests/player_read_access.test.sql
```
