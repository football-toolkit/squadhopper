---
status: accepted
date: 2026-12-16
decision-makers: repository owner
---

# 0023: Release database migrations through a Vercel Deployment Check, with a tested rollback for each

## Context and problem statement

The user profile Feature brings the first database table. Vercel puts a merge to `main` live as soon as it builds, so new code could go live before its migration ran, and a failed migration would still release code that needs it. Supabase has no down migrations, and the Free plan has no automatic backups ([KB](https://supabase.com/kb/faqs/platform/free-plan-backups)), so undoing a bad migration would mean writing SQL under pressure. How should migrations reach production, how are they undone, and where do agents find the rules?

## Decision drivers

- Code that needs a migration never goes live before it, and a failed migration releases nothing.
- Undoing a migration is prepared and tested before it's needed, not written during an incident.
- Nobody runs SQL on production by hand.
- It fits the tools already in use: Vercel's Git integration, the Supabase CLI in CI, and agents reading `AGENTS.md`.
- No new paid plan or service.

## Considered options

For the release:

1. Migrations at app start
2. Migrations in Vercel's build
3. A separate workflow on merge, racing the deploy
4. One GitHub Actions pipeline that migrates, then deploys with the Vercel CLI
5. Supabase's GitHub integration
6. **Vercel Deployment Checks gating the release**

For rollbacks:

1. Forward-only, with no rollbacks
2. A migration tool with down migrations, such as dbmate, instead of the Supabase CLI
3. **Stored rollback files, tested in CI**

For the rules:

1. The root `AGENTS.md`
2. A Claude-only path-scoped rule in `.claude/rules/`
3. A skill
4. **`supabase/AGENTS.md`**

## Decision outcome

Chosen options: **"Vercel Deployment Checks gating the release"**, **"Stored rollback files, tested in CI"** and **"`supabase/AGENTS.md`"**.

- **The release gate.** Vercel builds production from `main` as before, then holds the build until the check `Database migrations (production)` passes ([Deployment Checks](https://vercel.com/docs/deployment-checks)). Vercel sends the `vercel.deployment.ready` event to GitHub, and the `Migrate` workflow (`.github/workflows/migrate.yml`) checks out the deployed commit and runs `supabase db push --remote --yes` with three repository secrets. It reports the result itself, as a commit status set with `gh api`, and fails closed: it sets `pending` first, and `success` only when every step passed. Vercel's own status action counts a step whose result isn't in yet as passed, so a late failure could release code whose migration failed. Only production migrates: preview events skip the job, and a production event for a commit that isn't on `main`, such as a promoted preview, fails the check before any secret is used. Deploys stay with Vercel, and the release can't race the migration.
- **Rollbacks.** Each migration in `supabase/migrations/` has a rollback with the same name in `supabase/rollbacks/`, whose first line says whether it loses data. History only moves forward: a released migration is undone by releasing a new migration made from its rollback, through the same gate. CI's `migrations` job checks the pairs, rejects edits to a migration or rollback already on `main` (`db push` compares only versions, so it would apply nothing, and an old rollback is never round-tripped again), rejects transaction control statements, and round-trips the migrations a pull request adds, or the newest one: before, after, rolled back, reapplied, comparing schema dumps. This keeps the Supabase CLI, which `supabase start` and the rest of Supabase's tooling are built around.
- **The rules** are in `supabase/AGENTS.md`, which other agents read by the same convention. Claude Code reads `AGENTS.md` files only when no `CLAUDE.md` applies, and this repo has `.claude/CLAUDE.md` ([memory](https://code.claude.com/docs/en/memory)). So `supabase/CLAUDE.md` imports `@AGENTS.md`, and Claude Code loads it once Claude reads, writes or edits a file in that folder. A line in the root `AGENTS.md` points to the rules, for agents creating a new file there.

### Consequences

- Good, because a production build goes live only after its migrations were applied, and a failed run keeps the old version serving.
- Good, because every migration's rollback has been run in CI before it merges.
- Good, because a run that fails, is cancelled or times out never reports success. If the last step never runs, the check stays pending and the build stays held.
- Bad, because `CREATE INDEX CONCURRENTLY` and `VACUUM` are not allowed for now: they can't run inside a transaction, and the round trip runs each file in one. Our tables are small. Revisit when a large table needs them.
- Bad, because **Force Promote** in Vercel bypasses the check. It's the emergency exit, and the recovery guide says when to use it.
- Bad, because redeploying an older commit isn't a safe way back: its commit may already have a success status from its first release, so the new build may not be held. Instant Rollback, which promotes an existing build, is the way back.
- Bad, because the schema dump leaves out Supabase's own schemas, such as `auth`, so the round trip can't see what a rollback leaves there. The rules ask for a plain `CREATE` in those schemas (no `OR REPLACE`, `IF NOT EXISTS` or `DROP … IF EXISTS` first), so a leftover makes the second apply fail.
- Bad, because the round trip compares schema dumps exactly. A rollback that adds back a dropped column puts it at the end of the table, so the dumps differ. Such migrations already need the owner's OK and a split; how to compare them is decided when one comes up.
- Bad, because the flags are CLI v3's, pinned to 3.1.0: `db push` targets the local database unless `--remote` is given. v4 changes them, so the upgrade has to check both workflows.
- Bad, because the workflow sets the commit status with its own `gh api` calls rather than Vercel's action, so a change to how Vercel reads the check would have to be followed by hand.

### Confirmation

- CI's `migrations` job fails on a migration with no rollback, and on a rollback that leaves something behind. It passes with no migrations. The pull request that adds it proves this with temporary commits that never reach `main`.
- After the merge, the owner proves the gate: a production deployment is held until the check passes, and a wrong `SUPABASE_ACCESS_TOKEN` fails the check with nothing promoted.

## Pros and cons of the options

### Migrations at app start

- Bad, because serverless functions start many times, in parallel, and a failure would surface as broken requests ([Vercel](https://vercel.com/i/database-migrations-container-startup)).

### Migrations in Vercel's build

- Bad, because preview builds would need the production secrets, and a build that migrated but then failed would leave the old code running on a new schema.

### A separate workflow racing the deploy

- Good, because it's simple.
- Bad, because nothing makes Vercel wait: new code can go live before its migration, or after one that failed.

### One GitHub Actions pipeline that deploys with the Vercel CLI

- Good, because the order is explicit.
- Bad, because it replaces Vercel's Git integration and moves a Vercel token into GitHub, for what a Deployment Check gives without either.

### Supabase's GitHub integration

- Bad, because it applies migrations on its own schedule, with no link to when Vercel promotes a build.

### Forward-only, with no rollbacks

- Bad, because undoing a migration means writing its reverse during an incident, untested, with no backups to fall back on.

### A migration tool with down migrations

- Good, because down migrations are built in.
- Bad, because it replaces the Supabase CLI that CI already uses to start Supabase, and Supabase's maintainers advise a new migration instead of down migrations ([discussion #11263](https://github.com/supabase/supabase/discussions/11263)).

### The root `AGENTS.md`, a path-scoped rule, or a skill

- Bad, because the root file would load the rules in every session; a rule in `.claude/rules/` works for Claude only; and a skill has to be picked, while `supabase/AGENTS.md` (imported by `supabase/CLAUDE.md` for Claude Code) loads when an agent works on a file there.

## More information

- How it's used: [Change the database](../../how-to/database-migrations.md), and the rules in [`supabase/AGENTS.md`](../../../supabase/AGENTS.md).
- Related: [0011](0011-host-the-app-on-vercel.md), [0016](0016-use-supabase-for-authentication.md), [0019](0019-test-login-against-a-temporary-supabase-in-ci.md)
