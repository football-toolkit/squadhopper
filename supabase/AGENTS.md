# Database migration rules

Read these before changing anything under `supabase/`. The flow for people, with the setup and the recovery steps, is in the [how-to guide](../docs/how-to/database-migrations.md). Why it works this way: [ADR 0023](../docs/explanation/decisions/0023-release-migrations-through-a-deployment-check.md).

## Files

- `migrations/<timestamp>_<name>.sql` holds the migrations. `rollbacks/<timestamp>_<name>.sql` holds each one's rollback, with the same file name. Nothing applies a rollback by accident, because it isn't in `migrations/`.
- `<timestamp>` is 14 digits, `YYYYMMDDHHMMSS` in UTC, from `date -u +%Y%m%d%H%M%S`. `<name>` is snake_case. A new migration is newer than every migration already on `main`.

## Rules

- Every schema change is a new migration plus its rollback, with the same file name, in the same PR. Never edit a migration or a rollback once it's on `main`.
- Start every rollback's first line with `-- Data loss: yes` or `-- Data loss: no`, then a short reason, e.g. `-- Data loss: yes. Drops the teams table and everything saved in it.` State the data-loss line of each new rollback in the PR.
- A migration that would lose data that matters, such as dropping a column that holds data, needs the owner's explicit OK in the PR. Split it so the destructive step comes later, once nothing uses that data.
- To undo a released migration, release a new migration, `<new timestamp>_revert_<name>.sql`, made from the stored rollback. Its own rollback is the original migration.
- Never change the production database by hand, in the dashboard or with the CLI. Only the migrate workflow deploys.
- No transaction control in migrations or rollbacks: no `BEGIN`, `COMMIT`, `ROLLBACK` or `START TRANSACTION`, in any form. The runner wraps each file in a transaction, and ending it early leaves partial changes with no history row, so the retry fails with "already exists". CI rejects them. A PL/pgSQL body's `begin … end;` is fine.
- No `CONCURRENTLY` or `VACUUM`: not allowed for now, because our tables are small. They can't run inside a transaction, and CI rejects any file that contains either word. Revisit when a large table needs them.
- Keep a migration working with the code already live wherever possible. Rolling the code back (Vercel's Instant Rollback) never undoes a migration.
- In Supabase's own schemas, such as `auth`, `storage` or `extensions`, use a plain `CREATE`: no `OR REPLACE`, no `IF NOT EXISTS`, and no `DROP … IF EXISTS` first. The schema dump leaves those schemas out, so the round trip can't see what a rollback leaves there. With a plain `CREATE`, a leftover makes the second apply fail.
- Every new table: row-level security on, explicit grants, and a policy.
- Naming: plural table names, singular column names, snake_case.

## Checking

- Nothing to run locally. CI's `migrations` job checks the files and round-trips the migrations the PR adds, or the newest one, against a temporary Supabase: before, after, rolled back, reapplied.
- The file check fails when:
  - a migration has no rollback with the same name, or a rollback has no migration;
  - a file name doesn't fit, or there's a subfolder;
  - a rollback's first line isn't the data-loss line, or the file starts with a byte-order mark;
  - a file contains `CONCURRENTLY` or `VACUUM`, or a transaction control statement (`BEGIN`, `COMMIT`, `ROLLBACK`, `START TRANSACTION`);
  - the PR edits, renames or deletes a migration already on `main`. `db push` compares only versions and would apply nothing, so add a new migration instead;
  - the PR edits, renames or deletes a rollback already on `main`. CI round-trips only new migrations, so the change would never be tested;
  - an added migration is older than one on `main`, or has the same version as one on `main` or as another added one.
- The round trip compares schema dumps, which leave out Supabase's own schemas, such as `auth`. It can't see what a rollback leaves there, hence the plain-`CREATE` rule above.
- When it fails, open the job's log. The file check lists each problem with what to do. The round trip names the file and the step: an SQL error, or a `diff` between the schema it expected and the one it got.
