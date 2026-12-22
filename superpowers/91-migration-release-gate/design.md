# Design: gate production releases on database migrations

Issue: #91 (Task). Branch and change key: `91-migration-release-gate`.

## Intent

The user profile Feature brings the first database table. Before it lands, this change sets up how database changes are written, checked, released and undone. A production build goes live only after its migrations have been applied. Every migration has a rollback that CI has tested. The rules sit where agents read them when they work on migrations. Nothing is migrated yet, so the gate can be proven before any real migration depends on it.

## Goals

Issue #91's "Done when" list:

- [ ] On a merge to `main`, the migrate workflow runs only for the production deployment, after its build is ready, and reports the check; preview deployments don't run it
- [ ] With the Deployment Check on, a production deployment stays held until the check passes, then goes live at the production address
- [ ] With the check failing (a wrong secret), nothing is promoted and the old version keeps serving; after restoring the secret and re-running the workflow, the deployment is promoted
- [ ] CI fails when a migration has no rollback file (or the other way round), and runs the round trip on the newest migration; with no migrations, it passes
- [ ] `supabase/AGENTS.md` holds the rules, the root `AGENTS.md` points to it, and the how-to guide and a new ADR describe the release flow, rollbacks and recovery

The first three can only be proven after the merge, with the owner: the migrate workflow starts only from `main` (see "Proving it"). They stay unticked in the PR.

## Non-goals

From the issue: no tables and no Data API (the user profile Feature), no seed data, no backups, no staging environment, and no skill for writing migrations.

Also:

- No migration in this PR. The CI round trip is proven with temporary commits that never reach `main` (see "Proving it").
- No Supabase CLI and no Docker on the owner's machine. Migrations are written by hand and checked only in CI.

## Anti-goals

- **Nobody runs SQL on production by hand.** Not in the dashboard, not with the CLI. Only the migrate workflow changes the production database.
- **No secret values anywhere:** not in the repo, the docs, the logs or the conversation. The workflow reads three repository secrets, which the owner adds.
- **No down migrations in `migrations/`.** A rollback lives in `rollbacks/`, so nothing applies it by accident. Undoing a released migration means releasing a new migration.
- **No path filters on the CI job.** A required check has to report on every PR, and a filtered job would leave the PR waiting.

## Checked against the docs

Checked on 2026-12-10, before this design, against the official docs and the source of Supabase CLI 3.1.0, the version CI pins. The issue had seven points that were wrong or out of date. The corrections are also in the issue body, except point 5, which the owner settled in the dashboard.

1. **`supabase db push` targets the local database by default** in CLI v3 ([db push](https://supabase.com/docs/reference/cli/supabase-db-push), and the CLI's own `docs/supabase/db/push.md` at `v3.1.0`). The production push is `supabase db push --remote --yes`. A hosted push asks for confirmation, which defaults to No. A run that can't prompt needs `--yes`, or `SUPABASE_YES` set in the shell. `--linked` still works but is deprecated and goes away in v4.
2. **`supabase db dump` has no `--schema-only` flag.** The default dump holds only the schema, without data or roles, and leaves out Supabase's own schemas (auth, storage, extensions). It dumps the local database by default, and it runs `pg_dump` in a container ([db dump](https://supabase.com/docs/reference/cli/supabase-db-dump)).
3. **IPv6 is handled by the CLI.** The Free plan's direct connection is IPv6-only, while the shared pooler is IPv4 on every plan ([connecting](https://supabase.com/docs/guides/database/connecting-to-postgres)). `supabase link` uses the pooler unless `--skip-pooler` is given. When the direct host can't be reached, CLI 3.1.0 prints "Direct connection to … is unavailable because this environment does not support IPv6. Retrying via the IPv4 connection pooler." and retries through the pooler. The issue's IPv6 check needs nothing extra.
4. **`SUPABASE_DB_PASSWORD` is optional for the CLI.** Without it, the CLI uses the access token to create a temporary login role. `link` never connects to the database and ignores the password. The owner chose to keep the password secret, as the issue specifies. `SUPABASE_PROJECT_ID` is a variable the CLI reads to pick the project.
5. **Vercel's docs show no `repository_dispatch` toggle.** They say "Vercel sends `repository_dispatch` events to GitHub when the status of your deployment changes". The only toggle they document is a different one, the `deployment_status` Events toggle ([Vercel for GitHub](https://vercel.com/docs/git/vercel-for-github#repository-dispatch-events)). The owner checked the dashboard: Settings → Git does have a `repository_dispatch` Events toggle, and it's off today. The setup turns it on, as the issue said.
6. **A prerequisite the issue didn't list:** before adding GitHub Deployment Checks, automatic aliasing for production must be on, under Settings → Environments → Production ([Deployment Checks](https://vercel.com/docs/deployment-checks)).
7. **How the status action works.** `vercel/repository-dispatch/actions/status@v1` (tag `v1` is commit `30f760c6640485cd92f8c785ef361382555fb712`, on Node 20) behaves as follows, read from its source:
   - It sets a **commit status**, not a check run, on `client_payload.git.sha`.
   - Its main step sets "pending". Its post step, after all other steps, sets "failure" if a step's conclusion is `failure`, and "success" otherwise.
   - It needs `statuses: write`, and `actions: read` because it lists the run's jobs. Its only inputs are `name` and `github_token`.
   - So it must be the first step. A step that was cancelled or timed out isn't `failure`, so a run that times out would report **success** and release code whose migration never ran.
   - The final review found worse: the post step waits 5 seconds, then counts any step whose result isn't in yet as `success`. A failed `db push` that reports late would release code whose migration failed.
   - **The owner's decision:** don't use the action. The workflow sets the commit status itself with `gh api` (see below), so the check fails closed.

Confirmed as the issue says:

- `vercel.deployment.ready` "triggers after the deployment is created, and before checks are run". The payload has `environment` and `git.sha`, and the event fires for both preview and production.
- The workflow only runs once its file is on the default branch.
- Vercel "will hold each production deployment until all required checks pass". Force Promote bypasses the checks. Checks are added in Settings → Build and Deployment → Deployment Checks.
- The Deployment Checks page shows no plan restriction. The owner checked: this Hobby project has the Deployment Checks section and **Add Checks**.
- Supabase's maintainers suggest a new migration that undoes the change, not down migrations ([discussion #11263](https://github.com/supabase/supabase/discussions/11263)).
- `migration repair` "updates the tracking table only — it does not apply or revert any SQL" ([deployment guide](https://supabase.com/docs/guides/deployment/database-migrations)).
- Explicit `BEGIN`/`COMMIT` breaks the runner's transaction wrapper and leaves partial changes ([KB](https://supabase.com/kb/troubleshooting/partial-migrations-and-schema-inconsistencies-from-embedded-transactions)).
- The Free plan has no automatic backups ([KB](https://supabase.com/kb/faqs/platform/free-plan-backups)).
- `db push` runs each migration in a transaction, together with its history row. One exception, from the CLI's notes: `CREATE INDEX CONCURRENTLY`, `VACUUM` and similar statements can't run in a transaction. The runner commits what came before them, so a failure after that point leaves a migration half applied with no history row. The round trip runs each file in one transaction, where Postgres refuses them. The owner's decision: not allowed for now, because our tables are small; revisit when a large table needs them. The file check rejects them.
- Claude Code reads `AGENTS.md` files only when no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` is in the working directory or above it ([memory](https://code.claude.com/docs/en/memory)). This repo has `.claude/CLAUDE.md`, so `supabase/AGENTS.md` alone would never load. A subdirectory's `CLAUDE.md` loads "once Claude reads, writes, or edits another file in that subdirectory", and a relative `@` import resolves from the importing file. So `supabase/CLAUDE.md` imports `@AGENTS.md`, and the root pointer covers creating new files there. Corrected after the second PR review.

## Approaches

The issue settled the approach with the owner: a Vercel Deployment Check gates the release, and a stored, tested rollback comes with each migration. The rejected options go in the ADR (see below). This design settles only how to build it.

## What gets built

### Folders

- `supabase/migrations/<timestamp>_<name>.sql`: the migrations. Empty for now; the folder is kept with a `.gitkeep`.
- `supabase/rollbacks/<timestamp>_<name>.sql`: each migration's rollback, with the same file name. Also kept with a `.gitkeep`.
- `<timestamp>` is 14 digits, `YYYYMMDDHHMMSS` in UTC, and `<name>` is snake_case. Files are made by hand, with `date -u +%Y%m%d%H%M%S` for the timestamp, since the CLI only runs in CI.

### A rollback's first line

It says whether running it loses data, in a form CI can check:

```sql
-- Data loss: yes. Drops the profiles table and everything saved in it.
```

or `-- Data loss: no.` followed by a short reason. CI checks only that the line starts with `-- Data loss: yes` or `-- Data loss: no`. The reason is for people.

### The migrate workflow, `.github/workflows/migrate.yml`

```yaml
name: Migrate

on:
  repository_dispatch:
    types: [vercel.deployment.ready]

permissions: {}

jobs:
  migrate:
    # Vercel sends the event for previews too. Only production migrates.
    if: github.event.client_payload.environment == 'production'
    runs-on: ubuntu-latest
    timeout-minutes: 10
    concurrency:
      group: migrate-production
      cancel-in-progress: false
    permissions:
      contents: read
      statuses: write # to set the commit status Vercel waits for
    env: { CHECK_NAME: Database migrations (production), SHA: client_payload.git.sha, RUN_URL }
    steps:
      # Each report step: gh api POST repos/$GITHUB_REPOSITORY/statuses/$SHA,
      # context $CHECK_NAME, target_url $RUN_URL, GH_TOKEN in its own env.
      - name: Report the check as pending
        run: gh api … -f state=pending
      - name: Check out the deployed commit
        uses: actions/checkout@<same pin as ci.yml>
        with:
          ref: ${{ github.event.client_payload.git.sha }}
          fetch-depth: 0 # also fetches main
          persist-credentials: false
      # No secrets. Fails unless the commit is on main.
      - name: Check the deployed commit is on main
        env: { SHA: client_payload.git.sha }
        run: git merge-base --is-ancestor "$SHA" origin/main
      - name: Set up the Supabase CLI
        uses: supabase/setup-cli@<same pin as ci.yml>
        with:
          version: 3.1.0
      - name: Link the production project
        env: { SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_ID from secrets }
        run: supabase link --project-ref "$SUPABASE_PROJECT_ID"
      - name: Apply the migrations
        env: { all three secrets }
        run: supabase db push --remote --yes
      - name: Report the check as passed
        if: success()
        run: gh api … -f state=success
      - name: Report the check as failed
        if: failure() || cancelled()
        run: gh api … -f state=failure
```

This sketch shows the shape. The builder fills in the exact syntax. Decisions in it:

- **The check name** is `Database migrations (production)`. It is fixed and unique, and it names the environment, as Vercel's docs ask. The owner selects it in Deployment Checks. Renaming it later means updating that setting.
- **Only a commit on `main` migrates.** A preview promoted to production in Vercel sends a production event for its branch's commit, whose migrations aren't on `main`. Applying them would put unreviewed schema on production and leave every later release held. The step before `link`, with no secrets, fails unless the commit is an ancestor of `origin/main`. Found by the final review; the owner chose this fix.
- **The check fails closed.** The first step sets `pending`. Only the last two set the result: `success` when every step passed, `failure` when a step failed or the run was cancelled or timed out. If neither runs, the status stays `pending` and Vercel keeps the build held. No third-party action, so no `actions: read` and no Node 20 runtime.
- **Secrets only in the steps that need them**, as step `env`. The report steps and the checkout never see them, and only the report steps get `GH_TOKEN`.
- **`concurrency` on the job, not the workflow**, so skipped preview runs don't queue behind a production run. With `cancel-in-progress: false`, a running push is never stopped. GitHub keeps at most one run waiting. If a third deployment arrives, the waiting run is cancelled before it starts and never reports. That older deployment then stays held, which is right: the newer one includes its changes, and its `db push` applies everything pending.
- **Timeout of 10 minutes.** `link` and `push` take seconds to a minute. Ten minutes leaves room for a slow pooler without letting a hang hold a release for long.
- **No `workflow_dispatch` trigger.** A manual run has no deployment, so it has no commit to report the check on. To retry, re-run the failed run from the Actions tab. A re-run keeps the original event and its payload.
- **A redeploy of an older commit** creates a new production build. Its commit may already have a success status from its first release, so don't count on the build being held. The recovery guide points to Instant Rollback, which promotes an existing build and creates no event.

### The CI job, `migrations`, in `.github/workflows/ci.yml`

A second job next to `checks`. It runs in parallel, so the PR's wait barely grows. It starts the temporary Supabase only when there is something to round-trip.

1. **Check out** with `fetch-depth: 2`. On a pull request, CI checks out the merge commit, whose first parent is the tip of `main`. So `HEAD^1` lists what is already on `main`.
2. **Set up Node** from `.nvmrc`, with no `npm ci`: the checker uses only Node's built-ins.
3. **Check the migration files**: `node scripts/check-migration-files.ts`. It fails the job, listing every problem, when:
   - a migration has no rollback with the same name, or a rollback has no migration;
   - a file name isn't `<14 digits>_<snake_case>.sql`;
   - a rollback's first line isn't `-- Data loss: yes…` or `-- Data loss: no…`;
   - a migration or rollback contains `CONCURRENTLY` or `VACUUM`, in any case;
   - a migration or rollback has a top-level transaction control statement: `BEGIN`, `COMMIT`, `ROLLBACK`, `ABORT` or `START TRANSACTION`, with or without `WORK`/`TRANSACTION`, in any case. Comments, quoted strings and dollar-quoted bodies are skipped, so a PL/pgSQL `begin … end;` passes. With CLI 3.1.0, a `COMMIT` mid-file makes `db push` fail with the statements before it applied and no history row, so the retry fails with "already exists". Added after the second PR review;
   - the PR edits, renames or deletes a migration already on `main` (`git diff --name-only --no-renames --diff-filter=MDT HEAD^1 HEAD -- supabase/migrations/`, ignoring dotfiles). `db push` 3.1.0 compares only versions, so it would print "up to date", exit 0 and apply nothing. Added after the PR review;
   - the PR edits, renames or deletes a rollback already on `main` (the same `git diff`, on `supabase/rollbacks/`). CI round-trips only new migrations, so the change would never be tested. Added after the second PR review;
   - an added migration has the same version as one on `main`, or as another added one;
   - a file in either folder is a subfolder, or a rollback starts with a byte-order mark;
   - a migration the PR adds is older than a migration already on `main`. `db push` would refuse it after the merge, because the database is ahead of it, and the release would stay held. Catching it here is cheaper.

   It writes the migrations to round-trip to the step's output: those the PR adds, newest first, or the newest one when the PR adds none. With no migrations at all, it writes nothing and the job ends green: "No migrations to check".
4. **Set up the Supabase CLI**, the same pin as `checks`, only if there is something to round-trip.
5. **Start Supabase** with the same services as `checks`. Migrations may refer to `auth.users`, which the auth service creates.
6. **Round trip**: `scripts/round-trip-migrations.sh <versions…>`. For each migration `V`, newest first:
   1. `supabase db reset --last <n>`, where `n` counts `V` and every later migration, so the database stands just before `V`. Dump the schema as `before`.
   2. `supabase db reset --version V`, so the database stands just after `V`. Dump as `after`.
   3. Run `V`'s rollback. Dump as `rolled-back`. It must equal `before`.
   4. Run `V`'s migration again. Dump as `reapplied`. It must equal `after`.

   Dumps use `supabase db dump -f <file>`. Recent `pg_dump` versions write `\restrict` and `\unrestrict` lines with a random key. CLI 3.1.0 turns them into comments and, without `--keep-comments`, drops every comment line (`pg-dump.scripts.ts` and `pg-dump.env.ts`), so the dumps compare as they are. The script's own filter for them, which never matched, was removed after the PR review.

   An SQL error while running the rollback or the second apply fails with an `::error::` that names the file and the step, after psql's own message. On a mismatch the job fails and prints the `diff`.

   The rollback and the second apply run with `psql` against the local database, as the `postgres` role (the role the CLI's migration runner uses). They run in one transaction (`--single-transaction`) and stop at the first error (`ON_ERROR_STOP=1`), like the runner. `psql` runs inside the database container with `docker exec`, so the runner needs no Postgres client. Production never runs a rollback file directly: a revert is released as a new migration, through `db push`.

Why every added migration, not only the newest as the issue says: the issue's goal is "give every migration a tested rollback". A PR with two migrations would otherwise leave the older one untested. When the PR adds none, testing the newest still runs, as the issue asks, and shows the job still works. The "Done when" wording ("runs the round trip on the newest migration") is still met. The owner chose this.

Known limit: the comparison is exact. A rollback that adds back a column the migration dropped puts it at the end of the table, so the dump differs in column order. Such a migration already needs the owner's OK and a split (see the rules). If one comes up, how to compare it gets decided then.

### `scripts/check-migration-files.ts` and its tests

- A small Node script with no dependencies. It runs under Node 26's built-in TypeScript support and uses only erasable syntax. The checks are pure functions that take file names and first lines and return a list of problems. A thin `main` reads the folders and `git ls-tree HEAD^1`, prints the problems and writes the step output.
- Unit tests in `scripts/__tests__/check-migration-files.test.ts`, run by `npm test`. They cover each rule, the empty case and the choice of what to round-trip.
- `scripts` is added to the `lint`, `format` and `format:check` scripts in `package.json`. `typecheck` already covers it, because `tsconfig.json` includes `**/*.ts`. The AGENTS.md command list says what `lint` and `format` cover, so it gets updated.
- `scripts/round-trip-migrations.sh` is plain bash with `set -euo pipefail`. It isn't unit-tested; the temporary CI commits prove it (see "Proving it").

### Rules, `supabase/AGENTS.md` (new)

With `supabase/CLAUDE.md` (new), which imports it for Claude Code. From the issue's point 3, plus what the checks above found:

- Every schema change is a new migration plus its rollback, with the same file name, in the same PR. Never edit a migration or rollback once it's on `main`.
- File names and the rollback's first line, as above. The PR states the data-loss line of each new rollback.
- A migration that would lose data that matters (such as dropping a column that holds data) needs the owner's explicit OK in the PR. Split it so the destructive step comes later, once nothing uses that data.
- To undo a released migration, release `<new timestamp>_revert_<name>.sql`, made from the stored rollback. That new migration gets a rollback too: the original migration.
- Never change the production database by hand. Only the migrate workflow deploys.
- No transaction control (`BEGIN`, `COMMIT`, `ROLLBACK`, `START TRANSACTION`) in migrations or rollbacks. No `CONCURRENTLY` or `VACUUM`: not allowed for now, because our tables are small. Revisit when a large table needs them.
- A migration keeps working with the code already live wherever possible. Rolling the code back (Instant Rollback) never undoes a migration.
- In Supabase's own schemas, such as `auth`, a plain `CREATE`, with no `OR REPLACE`, `IF NOT EXISTS` or `DROP … IF EXISTS` first. The schema dump leaves those schemas out, so a leftover can only show up as a failed second apply. Added after the second PR review.
- Every new table: row-level security on, explicit grants, and a policy. The details come with the Data API in the user profile Feature.
- Naming: plural table names, singular column names, snake_case.
- Nothing to run locally: CI checks the files and round-trips the migrations. Where to read a failed run.

### Root `AGENTS.md`

- One line in the Code section: "Before changing anything under `supabase/`, read `supabase/AGENTS.md`."
- The Commands list: `lint` and `format` also cover `scripts/`.

### How-to guide, `docs/how-to/database-migrations.md` (new)

For people. It holds:

- **The flow:** write the migration and its rollback, open the PR, CI checks and round-trips them, merge, Vercel builds, the migrate workflow pushes, the build goes live. A Mermaid diagram of the issue's release gate.
- **Writing one:** file names, the data-loss line, the rules in short, with a link to `supabase/AGENTS.md`.
- **Reading a failed CI run:** the file check's list of problems, and the round trip's `diff`.
- **One-time setup**, for the owner, in order:
  1. In Supabase, reset the database password and create an access token.
  2. In GitHub, add the three repository secrets.
  3. In Vercel, check that automatic aliasing for production is on, and turn on `repository_dispatch` Events in Settings → Git.
  4. Merge.
  5. In Vercel, add the check `Database migrations (production)`. In the `main` ruleset, add `migrations` to the required checks.
  6. Prove it on the next merge: the deployment is held until the check passes. Then the failure test: set `SUPABASE_ACCESS_TOKEN` to a wrong value, merge a small change, and see the check fail with nothing promoted. Restore the token, re-run the failed run, and see the deployment promoted. The guide says to put the real token back right after.

  The guide names where each setting lives, never a value.
- **Recovery:** the issue's table, plus two notes:
  - On Hobby, Instant Rollback only goes back to the production deployment just before the current one, as `set-up-vercel.md` already says.
  - Don't redeploy an older commit: its commit may already have a success status, so the build may not be held. Use Instant Rollback.
  - Re-run a failed run only if it belongs to the newest production deployment. If a newer one is live, leave the old one held.

### Other docs

- `docs/how-to/README.md`: a row for the new guide.
- `docs/how-to/set-up-supabase.md`: the database password is now a GitHub secret the migrate workflow uses. A link to the new guide.
- `docs/how-to/set-up-vercel.md`: a merge goes live once the migrate check passes. Force Promote, and a link to the new guide's recovery section.
- `docs/how-to/development-workflow.md`, step 9: CI also runs the `migrations` job, and merging releases to production once the migrate check passes.
- `docs/explanation/architecture.md`:
  - the folder map: the `supabase/` row now covers migrations and rollbacks, plus a new `scripts/` row;
  - a new "Releasing to production" section with the gate's flow;
  - a link to the ADR.

### ADR 0023: Release database migrations through a Vercel Deployment Check, with a tested rollback for each

The options and the outcome come from the issue:

- **For the release:** migrations at app start; in Vercel's build; a separate workflow racing the deploy; one GitHub Actions pipeline that migrates and then deploys with the Vercel CLI; Supabase's GitHub integration; Vercel Deployment Checks gating the release (chosen).
- **For rollbacks:** forward-only with no rollbacks; a migration tool with down migrations (such as dbmate) instead of the Supabase CLI; stored and tested rollback files (chosen).
- **For the rules:** the root `AGENTS.md`; a Claude-only path-scoped rule in `.claude/rules/`; a skill; `supabase/AGENTS.md` (chosen).

Consequences it records:

- Why the workflow sets the commit status itself, failing closed, and not with Vercel's status action.
- Force Promote as the emergency exit.
- What a redeploy does.
- The exact-compare limit.
- The pinned CLI v3 flags, which v4 changes.

It goes under "Stack and architecture" in the index.

## Proving it

### Before the merge, in CI (the round trip and the file check)

The owner's rules: nothing is installed locally. CI runs only on PRs, so the branch needs a draft PR. The pushes go in this order, waiting for each CI run to finish, because `concurrency` cancels a run when a newer push arrives:

1. Push the finished change and open the draft PR. Expected: `migrations` is green with "No migrations to check", and `checks` is green.
2. **Temporary commit A:** add `supabase/migrations/<ts>_round_trip_probe.sql` (one small table with row-level security on), with no rollback. Expected: `migrations` fails at the file check, naming the missing rollback.
3. **Temporary commit B:** add a rollback that leaves something behind (it drops the table but not a function the migration also created). Expected: the file check passes, and the round trip fails at the comparison with `before`, printing the leftover in the diff.
4. **Temporary commit C:** fix the rollback. Expected: the round trip passes, including the second apply.
5. **Revert A to C** with `git revert`. Expected: green again, with nothing under `migrations/`.
6. Fill in the PR body with links to each run. Tick the issue's fourth and fifth "Done when" items, after showing the owner each line before and after ticking. Mark the PR ready for review.

The squash merge keeps the probe out of `main`. The owner's OK is asked once, before step 1, for this sequence. Any other push, such as a fix after an unexpected failure, needs a new OK.

### After the merge, with the owner (the gate)

The migrate workflow can't run before the merge: `repository_dispatch` starts only workflows on `main`, and a manual run has no deployment to report on. After the owner's setup:

- **Done when 1:** the merge's production deployment starts a migrate run that pushes nothing and reports the check. Preview deployments show skipped runs.
- **Done when 2:** the next merge's deployment shows as held until the check passes, while the old version keeps serving the production address.
- **Done when 3:** the failure test with a wrong `SUPABASE_ACCESS_TOKEN`, then a re-run after restoring it. The access token, not the password: the CLI doesn't need `SUPABASE_DB_PASSWORD` (without one, it creates a temporary login role from the access token), so a wrong password could look like a doubtful test. A wrong token makes `supabase link` fail, because `link` must fetch the project from the Management API and has no fallback.
  - **Extra, optional:** a wrong `SUPABASE_DB_PASSWORD` with the right token. The CLI 3.1.0 source uses a password that is set as given, and creates the temporary login role only when no password is set, so `db push` should fail on the bad login. This comes from reading the source, not from a run. It's kept as an extra, run only if the owner wants it, and the result is recorded either way.
  - The PR and the follow-up comment say which secret each test used.

The PR leaves these three unticked and says why.

### Locally, before every commit

`npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` and `npm run build`.

## Left to the builder

- The exact YAML, and how the round-trip script finds the database container and reads the migration list.
- The checker's messages, which should say what to do, not just what's wrong.
- The probe migration's content in the temporary commits.
- The exact wording of the rules, the guide and the ADR.
