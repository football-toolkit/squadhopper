# How to change the database

Every change to the database's schema is a migration, with a rollback that undoes it. CI checks both before a pull request can merge. After the merge, a production build goes live only once its migrations have been applied. Nobody changes the production database by hand. Why it works this way: [ADR 0023](../explanation/decisions/0023-release-migrations-through-a-deployment-check.md). The rules agents follow are in [`supabase/AGENTS.md`](../../supabase/AGENTS.md).

## The flow

1. Write the migration and its rollback (see [Write one](#write-one)), and open a pull request.
2. CI's `migrations` job checks the files and round-trips the migrations: it applies each one, runs its rollback, checks the schema is back where it was, and applies it again.
3. Merge. Vercel builds production.
4. Vercel holds the build and starts the `Migrate` workflow, which applies the migrations to the production database with `supabase db push`.
5. When the workflow passes, Vercel promotes the build, and it goes live. When it fails, the build stays held, and the old version keeps serving.

```mermaid
flowchart TD
    merge[Merge to main] --> build[Vercel builds production]
    build -->|build fails| stop[Stop: nothing migrated, the old version stays live]
    build -->|build ready| held[Held by the Deployment Check]
    held --> migrate[Migrate workflow: supabase db push]
    migrate -->|fails| failed[Check fails: the build stays held, the old version stays live]
    migrate -->|passes| live[Check passes: Vercel promotes the build, it goes live]
```

## Write one

- Put the migration in `supabase/migrations/<timestamp>_<name>.sql`, and its rollback in `supabase/rollbacks/` with the same file name.
- `<timestamp>` is 14 digits, `YYYYMMDDHHMMSS` in UTC: run `date -u +%Y%m%d%H%M%S`. `<name>` is snake_case, e.g. `20261215120000_add_teams.sql`. It must be newer than every migration already on `main`.
- Start the rollback's first line with `-- Data loss: yes` or `-- Data loss: no`, then a short reason, e.g. `-- Data loss: yes. Drops the teams table and everything saved in it.`
- No transaction control: no `BEGIN`, `COMMIT`, `ROLLBACK` or `START TRANSACTION` (a PL/pgSQL body's `begin … end;` is fine). No `CONCURRENTLY` or `VACUUM` either: not allowed for now, because our tables are small. Revisit when a large table needs them. Every new table gets row-level security, explicit grants and a policy.
- A migration that would lose data that matters needs the owner's OK in the pull request, and is split so the destructive step comes later.
- The full list of rules is in [`supabase/AGENTS.md`](../../supabase/AGENTS.md).

There's nothing to run locally: CI runs the Supabase CLI.

## Read a failed CI run

Open the failed `migrations` job on the pull request.

- **"Check the migration files" failed:** it lists each problem as an annotation, with what to do, such as:
  - a migration with no rollback, or a rollback with no migration;
  - a file name that doesn't fit, or a subfolder;
  - a rollback without the data-loss line, or one that starts with a byte-order mark;
  - a file that contains `CONCURRENTLY` or `VACUUM`, or a transaction control statement;
  - a migration already on `main` that the pull request edits, renames or deletes (add a new migration instead);
  - a rollback already on `main` that the pull request edits, renames or deletes;
  - an added migration older than one already on `main`, or with the same version as one on `main` or as another added one.
- **"Start Supabase" failed:** an SQL error the first time a migration is applied fails here, because starting Supabase applies every migration. The Supabase CLI's error is in that step's log. The `checks` job also starts Supabase, so expect it to fail there too, at "Wait for Supabase".
- **"Round-trip the migrations" failed:** the error annotation names the file to fix and the step that failed.
  - **An SQL error** while running the rollback, or while applying the migration a second time: psql's error is just above the annotation.
  - **The rollback doesn't undo the migration:** a `diff` from the schema before the migration to the schema after the rollback. Lines starting with `+` are left over after the rollback. Lines starting with `-` were there before the migration and the rollback didn't put back.
  - **The second apply differs from the first:** a `diff` from the schema after the first apply to the schema after the second. Lines starting with `+` appear only after the second apply, and lines starting with `-` only after the first. Usually the rollback left something behind that changed how the migration ran.

## One-time setup

The owner does this once, in this order. It names where each setting lives. The values go only into the settings themselves, never into the repo, an issue or a pull request.

1. **In Supabase:** reset the database password in Project Settings → Database. Nothing uses it today, and it can't be viewed after creation. Then create an access token in your account's Access Tokens page.
2. **In GitHub:** in the repository's Settings → Secrets and variables → Actions, add three repository secrets: `SUPABASE_ACCESS_TOKEN` (the token), `SUPABASE_DB_PASSWORD` (the new password) and `SUPABASE_PROJECT_ID` (the project ID, in Supabase's Project Settings → General).
3. **In Vercel:**
   - In Settings → Environments → Production, check that "Auto-assign Custom Production Domains" is on. Vercel requires it for Deployment Checks.
   - In Settings → Git, turn on **`repository_dispatch` Events**. Without it, the `Migrate` workflow never starts.
4. **Merge the pull request.** The first run applies nothing and reports the check. This release goes live without a hold, which is fine, since nothing is migrated.
5. **Turn the gate on:**
   - In Vercel, Settings → Build and Deployment → Deployment Checks, add the check `Database migrations (production)`, provider GitHub.
   - In GitHub, add `migrations` to the required status checks of the `main` ruleset, so a migration without a tested rollback can't merge.
6. **Prove it on the next merge** (any small change). The production deployment shows as held, waiting for the check, while the old version keeps serving. It goes live only after the workflow passes.

   Then the failure test: set `SUPABASE_ACCESS_TOKEN` to a wrong value and merge a small change. The check fails and nothing is promoted. Put the real token back right after, re-run the failed run from the Actions tab, and see the deployment promoted.

## Recovery

| What went wrong | What to do |
| --- | --- |
| The `Migrate` workflow failed (network, wrong secret, paused project) | Fix the cause. If the failed run belongs to the newest production deployment, re-run it from the Actions tab, and the held build is promoted when it passes. If a newer deployment is already live, leave the old one held |
| The check failed with "is not on main" | A preview was promoted to production. Its migrations never run. Promote or redeploy a build of `main` instead |
| The migration itself is wrong and didn't apply | Its transaction rolled it back. Merge a fix |
| A released migration must be undone | Release a revert migration made from its rollback file, together with the code that matches (see [`supabase/AGENTS.md`](../../supabase/AGENTS.md)) |
| The released code is broken, the schema is fine | Vercel's [Instant Rollback](set-up-vercel.md#roll-back-production), then fix forward |
| Emergency, the check can't pass | **Force Promote** the deployment in Vercel, then fix |

- On Hobby, Instant Rollback only goes back to the production deployment just before the current one.
- Don't redeploy an older commit to go back. Its commit may already have a success status from its first release, so don't count on the new build being held. Use Instant Rollback instead, which promotes an existing build.
- There's no manual way to start the `Migrate` workflow: a manual run has no deployment to report the check on. Re-run a failed run instead, only if it belongs to the newest production deployment. A re-run keeps the original deployment's details.

## Where next

- 💡 Why a Deployment Check, and rollbacks tested in CI: [ADR 0023](../explanation/decisions/0023-release-migrations-through-a-deployment-check.md)
- 🛠️ Hosting, deploys and rollbacks: [Set up Vercel](set-up-vercel.md)
- 🛠️ The Supabase project: [Set up Supabase](set-up-supabase.md)
- ⬆️ [How-to guides](README.md)
- 🏠 [Docs home](../README.md)
