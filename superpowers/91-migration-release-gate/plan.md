# Gate production releases on database migrations: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A production build goes live only after the migrate workflow has applied its migrations, and CI proves every migration's rollback before it can merge.

**Architecture:** A `migrations` job in CI checks the file pairs with a small Node script and round-trips the migrations against a temporary Supabase with a bash script. A `Migrate` workflow, started by Vercel's `vercel.deployment.ready` event, runs `supabase db push --remote --yes` and reports the Deployment Check Vercel waits for. The rules for agents live in `supabase/AGENTS.md`, and the rules for people in a how-to guide and ADR 0023.

**Tech Stack:** Node 26 (`.nvmrc`, built-in TypeScript), Vitest, Supabase CLI 3.1.0, GitHub Actions, Vercel Deployment Checks.

**Spec:** [design.md](design.md), as of `f5f104d` + `36caa41`. Issue #91. Branch: `91-migration-release-gate`.

## Global Constraints

- No new dependencies, and nothing installed locally: no Supabase CLI, no Docker, no actionlint. Only project dependencies run locally. Workflows are proven in CI and, after the merge, with the owner.
- No secret values anywhere: not in files, commits, logs, the PR or the conversation. The workflow reads the repository secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` and `SUPABASE_PROJECT_ID`, by name only.
- Pins, copied from `ci.yml`: `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`, `actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0`, `supabase/setup-cli@689adcfb80d947100a1eab127289b97d1fb07b13 # v3.2.0` with `version: 3.1.0`. No third-party action reports the check: `migrate.yml` sets the commit status itself with `gh api`.
- Fixed names: the check `Database migrations (production)`, the CI job `migrations`, the workflow `Migrate` in `.github/workflows/migrate.yml`, the concurrency group `migrate-production`.
- File names: `<14 digits>_<snake_case>.sql`, the same name in `supabase/migrations/` and `supabase/rollbacks/`. A rollback's first line starts with `-- Data loss: yes` or `-- Data loss: no`.
- Run the checker as `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-migration-files.ts`. `package.json` has no `type`, so Node detects ES module syntax and would otherwise warn on every run. The design's `.ts` name stays.
- Stage by explicit path only. Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Before every commit: `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`. `npm run build` too, before the first push.
- Ask the owner before every push and every `gh` command that changes GitHub. The one exception is Task 8's sequence, which gets a single OK. Never tick the owner's review checkbox. Done-when 1–3 stay unticked in the PR.

## Review Focus

- **The first migration is round-tripped.** With one migration, `db reset --last 1` must apply none. Read from the CLI 3.1.0 source: `--last` equal to the total resolves to version `"-"`, and no version is `<= "-"`. The probe in Task 8 is the only migration, so it proves this case. If the reset errors instead, stop and report: don't work around it.
- **`.gitkeep` and other dotfiles in the two folders** are ignored, not reported as bad names. Task 1 has a test.
- **A rollback saved with Windows line endings** (`-- Data loss: no.\r`) still passes the first-line check. Task 1 has a test.
- **A failed, cancelled or timed-out migrate run never reports success.** It can't run before the merge, so the reviewer checks that the first step sets `pending`, `Report the check as passed` runs only `if: success()`, and `Report the check as failed` runs `if: failure() || cancelled()`. Task 3 greps for them.
- **Preview deployments never migrate**, and the secrets never reach the report or checkout steps. Task 3 greps for the job's `if` and checks that the secrets appear only in the `link` and `push` steps' `env`.

---

### Task 1: Check the migration files (TDD)

**Files:**
- Create: `scripts/check-migration-files.ts`, `scripts/__tests__/check-migration-files.test.ts`, `supabase/migrations/.gitkeep`, `supabase/rollbacks/.gitkeep`
- Modify: `package.json` (`lint`, `format`, `format:check`), `AGENTS.md` (the `lint` and `format` lines under Commands)

**Interfaces:**
- Produces:
  ```ts
  export type MigrationFolders = {
    migrations: string[]; // file names in supabase/migrations on this commit
    rollbacks: string[]; // file names in supabase/rollbacks on this commit
    rollbackFirstLines: Record<string, string>; // rollback file name → its first line
    fileTexts: Record<string, string>; // "supabase/<folder>/<name>" → the file's text
    migrationsOnMain: string[]; // file names in supabase/migrations at HEAD^1
    migrationsChangedFromMain: string[]; // migrations on main this commit edits, deletes or changes the type of
    rollbacksChangedFromMain: string[]; // the same, for rollbacks on main
    subfolders: string[]; // paths of subfolders in either folder
  };
  export function findProblems(folders: MigrationFolders): string[];
  export function pickRoundTrip(folders: MigrationFolders): string[]; // 14-digit versions, newest first
  export function topLevelStatements(sql: string): string[]; // statements, with comments, strings and dollar-quoted bodies blanked
  ```
  Both ignore names that start with `.`. When run directly (`import.meta.main`), the script:
  - reads the two folders, files and subfolders apart (a missing folder counts as empty), the text of every file, `git ls-tree --name-only HEAD^1 -- supabase/migrations/` and `git diff --name-only --no-renames --diff-filter=MDT HEAD^1 HEAD -- supabase/migrations/`, and the same for `supabase/rollbacks/` (basenames; a rename shows as a deletion plus an addition);
  - on problems, prints each one and exits 1;
  - otherwise prints the versions to round-trip, or `No migrations to check`;
  - writes `versions=<space-separated versions>` to `$GITHUB_OUTPUT` when that variable is set. The value is empty when there is nothing to round-trip.
- Task 2 consumes the step output `versions`.

- [ ] **Step 1: Write the failing tests** in `scripts/__tests__/check-migration-files.test.ts`. They use a helper that builds `MigrationFolders` from file names, with `-- Data loss: no.` as every rollback's first line unless a test says otherwise. Each test asserts on the problems' text, with `toContain` on the file name named:
  - `passes with no migrations`: `findProblems` → `[]`, `pickRoundTrip` → `[]`.
  - `ignores dotfiles such as .gitkeep`: `.gitkeep` in both folders → `[]`.
  - `names a migration without a rollback`: one problem naming the file and `supabase/rollbacks/`.
  - `names a rollback without a migration`: one problem naming the file and `supabase/migrations/`.
  - `rejects file names that are not <14 digits>_<snake_case>.sql`: `2026121512000_add_teams.sql` (13 digits), `20261215120000_Add-Teams.sql` and `20261215120000_add_teams.txt` each give a problem naming the file.
  - `checks the data-loss line of each rollback`: `-- Data loss: yes. Drops the teams table.`, `-- Data loss: no.` and `-- Data loss: no.\r` pass. `-- Drops the teams table` and `-- Data loss: maybe` each give a problem that quotes the expected start.
  - `rejects an added migration older than one on main`: main has `20261215120000_add_teams.sql`, and the PR adds `20261214120000_add_players.sql` → one problem naming both files.
  - Added after the owner's decisions and the PR review:
    - `rejects statements that can't run in a transaction`: `CONCURRENTLY` or `VACUUM`, in any case, in a migration or a rollback → one problem naming the file, the word and "not allowed for now". A name that only contains the word, such as `vacuum_cleaners`, passes.
    - `names a byte-order mark at the start` of a rollback → one problem that says "byte-order mark".
    - `rejects changes to a migration already on main`: edited, deleted, and replaced by one with the same version each give a problem naming the file and "already on main". Dotfiles and an unchanged migration pass.
    - `rejects an added migration with the same version as one on main`, and `rejects two added migrations with the same version` → one problem naming both files and "same version".
    - `names a subfolder instead of crashing`, in each folder → one problem naming its path.
    - `rejects changes to a rollback already on main`: edited and deleted each give a problem naming the rollback and "already on main". An unchanged rollback passes.
    - `rejects transaction control statements`: `BEGIN`, `COMMIT`, `ROLLBACK` and `START TRANSACTION`, with the `WORK`/`TRANSACTION` forms, in any case, in a migration or a rollback → one problem naming the file and the statement. A PL/pgSQL body, `BEGIN ATOMIC`, comments and strings pass.
  - `round-trips the added migrations, newest first`: main has `20261201000000_a.sql`, and the PR adds `20261210000000_b.sql` and `20261211000000_c.sql` → `["20261211000000", "20261210000000"]`.
  - `round-trips the newest migration when the PR adds none`: main and HEAD both have `…_a.sql` and `…_b.sql` → the newer version only.
- [ ] **Step 2: Run** `npx vitest run scripts/__tests__/check-migration-files.test.ts`. Expected: FAIL, the module isn't found.
- [ ] **Step 3: Implement** `scripts/check-migration-files.ts` with only Node built-ins and erasable TypeScript syntax. Names match `/^(\d{14})_([a-z][a-z0-9]*(?:_[a-z0-9]+)*)\.sql$/`, and the first line matches `/^-- Data loss: (yes|no)\b/`. Each message says what to do, e.g. "Add supabase/rollbacks/<name> with the same name". `main` uses `node:fs` and `node:child_process` (`execFileSync("git", [...])`).
- [ ] **Step 4: Run** the test file again. Expected: PASS. Then `npm test`. Expected: all pass.
- [ ] **Step 5: Wire it in.** Add `scripts` after `e2e` in `lint`, `format` and `format:check`, and in AGENTS.md's `lint` and `format` lines ("`src/`, `messages/`, `e2e/`, `scripts/` and the config files"). Add the two empty `.gitkeep` files. Run `npm run format`.
- [ ] **Step 6: Run the script on this branch:** `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-migration-files.ts`. Expected: `No migrations to check`, exit 0, and no warning. Then `GITHUB_OUTPUT=$(mktemp) node …` and `cat` the file. Expected: `versions=`.
- [ ] **Step 7: Run** `npm run lint && npm run typecheck && npm run format:check`. Expected: all pass. If `typecheck` rejects `import.meta.main`, stop and report: don't add a dependency.
- [ ] **Step 8: Commit**
  ```bash
  git add scripts/check-migration-files.ts scripts/__tests__/check-migration-files.test.ts supabase/migrations/.gitkeep supabase/rollbacks/.gitkeep package.json AGENTS.md
  git commit -m "ci: check that every migration has a rollback"
  ```

### Task 2: The round trip and the `migrations` CI job

**Files:**
- Create: `scripts/round-trip-migrations.sh`
- Modify: `.github/workflows/ci.yml` (a new job after `checks`)

**Interfaces:**
- Consumes: the `versions` step output from Task 1.
- Produces: the job `migrations`, which the owner adds to the `main` ruleset after the merge. `bash scripts/round-trip-migrations.sh <version>…`.

- [ ] **Step 1: Write `scripts/round-trip-migrations.sh`** (`#!/usr/bin/env bash`, `set -euo pipefail`):
  - `db` is the one container named by `docker ps --filter 'name=^supabase_db_' --format '{{.Names}}'`. If there isn't exactly one, it fails with a message.
  - `dump <file>`: `supabase db dump -f "$file"`. CLI 3.1.0 already drops the `\restrict` lines with the other comments, so the dump needs no filter.
  - `run_sql <file> <message>`: `docker exec -i -e PGPASSWORD=postgres "$db" psql -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction -q -f - < "$file"`. `--single-transaction` needs `-f`, so it reads stdin through `-f -`. `postgres` is the local stack's fixed development password, not a secret. On an error, it prints `::error file=<file>::<message>`, which names the step (running the rollback, or the second apply), and exits 1.
  - For each version `V` in the arguments, in the given order:
    - `m` is the one file `supabase/migrations/${V}_*.sql`, and `r` is `supabase/rollbacks/$(basename "$m")`.
    - `n` is the number of migrations whose version is `>= V`.
    - `supabase db reset --last "$n"`, then dump `before`.
    - `supabase db reset --version "$V"`, then dump `after`.
    - `run_sql "$r"`, dump `rolled-back`, and `diff -u before rolled-back`.
    - `run_sql "$m"`, dump `reapplied`, and `diff -u after reapplied`.
    - On a difference it prints `::error::` plus which comparison failed and which file to fix, and exits 1. Dumps go in `$RUNNER_TEMP`, or `mktemp -d` outside CI.
  - Run `bash -n scripts/round-trip-migrations.sh`. Expected: no output.
- [ ] **Step 2: Add the job to `ci.yml`**, with a comment that the `main` ruleset will require it by name. It runs in parallel with `checks`, on `ubuntu-latest`, with `timeout-minutes: 15`: a cold `supabase start`, plus two resets and four dumps per migration.
  1. Check out with `fetch-depth: 2` and `persist-credentials: false`.
  2. Set up Node from `.nvmrc`, with no `cache` and no `npm ci`.
  3. `id: files`, named `Check the migration files`, runs the checker command from Global Constraints.
  4. Set up the Supabase CLI, `if: steps.files.outputs.versions != ''`.
  5. Start Supabase, same `if`, in the foreground: `supabase start -x` with the same service list as `checks`.
  6. Round-trip the migrations, same `if`, with `env: VERSIONS: ${{ steps.files.outputs.versions }}` and `run: bash scripts/round-trip-migrations.sh $VERSIONS`. The versions arrive through `env` and are never put into the script directly.
- [ ] **Step 3: Check the YAML parses:** `npx prettier .github/workflows/ci.yml > /dev/null`. Expected: exit 0. Prettier is a project dependency. Don't reformat the file.
- [ ] **Step 4: Commit**
  ```bash
  git add scripts/round-trip-migrations.sh .github/workflows/ci.yml
  git commit -m "ci: round-trip new migrations against a temporary Supabase"
  ```

### Task 3: The migrate workflow

**Files:** Create `.github/workflows/migrate.yml`.

**Interfaces:** Produces the commit status `Database migrations (production)`, which the owner selects in Vercel's Deployment Checks.

- [ ] **Step 1: Write `migrate.yml`** from the design's sketch, with the pins from Global Constraints:
  - `on.repository_dispatch.types: [vercel.deployment.ready]`, and `permissions: {}` at the top.
  - The job `migrate` has `if: github.event.client_payload.environment == 'production'`, `timeout-minutes: 10`, job-level `concurrency` (`migrate-production`, `cancel-in-progress: false`) and permissions `contents: read` and `statuses: write`, each with the design's comment. Job `env`: `CHECK_NAME: Database migrations (production)`, `SHA` from `client_payload.git.sha`, and `RUN_URL`.
  - The steps, in order:
    1. `Report the check as pending`: `gh api --method POST --silent "repos/$GITHUB_REPOSITORY/statuses/$SHA"` with `state=pending`, `context="$CHECK_NAME"`, a description and `target_url="$RUN_URL"`. `GH_TOKEN: ${{ github.token }}` in this step's `env` only.
    2. Checkout of `${{ github.event.client_payload.git.sha }}` with `fetch-depth: 0` (it also fetches `main`) and `persist-credentials: false`.
    3. `Check the deployed commit is on main`, with no secrets: fails with an `::error::` unless `git merge-base --is-ancestor "$SHA" origin/main`.
    4. setup-cli `3.1.0`.
    5. `supabase link --project-ref "$SUPABASE_PROJECT_ID"`, with `env` `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_ID` from `secrets`.
    6. `supabase db push --remote --yes`, with all three secrets in `env`.
    7. `Report the check as passed`: `if: success()`, the same call with `state=success`.
    8. `Report the check as failed`: `if: failure() || cancelled()`, the same call with `state=failure`.
  - No `workflow_dispatch` trigger.
- [ ] **Step 2: Check it:**
  - `npx prettier .github/workflows/migrate.yml > /dev/null`. Expected: exit 0.
  - `grep -n "secrets\." .github/workflows/migrate.yml`. Expected: five lines, all inside steps 5 and 6.
  - `grep -n "state=pending\|if: success()\|if: failure() || cancelled()\|environment == 'production'" .github/workflows/migrate.yml`. Expected: one line each.
  - `grep -c "actions: read\|status@" .github/workflows/migrate.yml`. Expected: `0`.
- [ ] **Step 3: Commit**
  ```bash
  git add .github/workflows/migrate.yml
  git commit -m "ci: apply migrations before Vercel promotes a production build"
  ```

### Task 4: The rules for agents

**Files:** Create `supabase/AGENTS.md`, and `supabase/CLAUDE.md`, which imports it with `@AGENTS.md` (added after the second PR review: Claude Code reads `AGENTS.md` only when no `CLAUDE.md` applies, and this repo has `.claude/CLAUDE.md`). Modify `AGENTS.md` (Code section).

- [ ] **Step 1: Write `supabase/AGENTS.md`** with each rule in the design's "Rules" list, worded as instructions, plus where to read a failed `migrations` run (the file check's list, or the round trip's annotation for an SQL error or its `diff`) and a link to the how-to guide (`../docs/how-to/database-migrations.md`, Task 5).
- [ ] **Step 2: Add the pointer** as the Code section's first bullet in the root `AGENTS.md`: "Before changing anything under `supabase/`, read `supabase/AGENTS.md`."
- [ ] **Step 3: Check** `grep -c "^- " supabase/AGENTS.md`. Expected: at least 10, one per design rule. `grep -n "supabase/AGENTS.md" AGENTS.md`. Expected: one line.
- [ ] **Step 4: Commit**
  ```bash
  git add supabase/AGENTS.md AGENTS.md
  git commit -m "docs: add the migration rules for agents"
  ```

### Task 5: The how-to guide and the other how-tos

**Files:**
- Create: `docs/how-to/database-migrations.md`
- Modify: `docs/how-to/README.md`, `docs/how-to/set-up-supabase.md`, `docs/how-to/set-up-vercel.md`, `docs/how-to/development-workflow.md` (step 9)

- [ ] **Step 1: Write the guide** with the design's five parts, in its order:
  - the flow, with a Mermaid diagram of the release gate;
  - writing one;
  - reading a failed CI run;
  - the one-time setup, steps 1–6 exactly as the design lists them, step 6 with the wrong-`SUPABASE_ACCESS_TOKEN` failure test and "put the real token back right after";
  - recovery: the issue's five-row table, plus the design's two notes.

  It names where each setting lives and never a value. It ends with a "Where next" section, like the other guides.
- [ ] **Step 2: Update the other how-tos**, as the design's "Other docs" says:
  - the README row;
  - `set-up-supabase.md`: the database password is now a GitHub secret the migrate workflow uses, with a link to the guide;
  - `set-up-vercel.md`: a merge goes live once the migrate check passes, Force Promote, and a link to the guide's recovery section;
  - `development-workflow.md`, step 9: CI also runs `migrations`, and merging releases once the migrate check passes.
- [ ] **Step 3: Check** `grep -n "SUPABASE_ACCESS_TOKEN" docs/how-to/database-migrations.md`. Expected: it appears in the failure test. Then run the link check from Task 7 Step 2. Expected: no output.
- [ ] **Step 4: Commit**
  ```bash
  git add docs/how-to/database-migrations.md docs/how-to/README.md docs/how-to/set-up-supabase.md docs/how-to/set-up-vercel.md docs/how-to/development-workflow.md
  git commit -m "docs: add a how-to guide for database migrations"
  ```

### Task 6: ADR 0023 and the architecture overview

**Files:**
- Create: `docs/explanation/decisions/0023-release-migrations-through-a-deployment-check.md`
- Modify: `docs/explanation/decisions/README.md`, `docs/explanation/architecture.md`

- [ ] **Step 1: Write the ADR** from `templates/adr.md`:
  - `status: accepted`, `date:` the day it's written;
  - the title from the design;
  - the three groups of options, with the chosen one in each;
  - the consequences the design lists.
- [ ] **Step 2: Add a row** under "Stack and architecture" in the index.
- [ ] **Step 3: Update `architecture.md`:**
  - the `supabase/` row in the folder map now covers migrations and rollbacks;
  - a new `scripts/` row;
  - a "Releasing to production" section before "Environments", with the gate's flow and a link to the ADR and the guide.
- [ ] **Step 4: Commit**
  ```bash
  git add docs/explanation/decisions/0023-release-migrations-through-a-deployment-check.md docs/explanation/decisions/README.md docs/explanation/architecture.md
  git commit -m "docs: record the migration release gate in an ADR"
  ```

### Task 7: Check the whole branch locally

**Files:** none changed, unless a check fails.

- [ ] **Step 1:** Run `npm test && npm run lint && npm run typecheck && npm run format:check && npm run build`. Expected: all pass, and the working tree is clean.
- [ ] **Step 2:** Check the relative links in the changed Markdown:
  ```bash
  for f in $(git diff --name-only main...HEAD -- '*.md'); do
    grep -o -E '\]\([^)#]+' "$f" | sed 's/^](//' | grep -v -E '^(https?:|mailto:)' | while read -r l; do
      [ -e "$(dirname "$f")/$l" ] || echo "BROKEN: $f -> $l"
    done
  done
  ```
  Expected: no output.
- [ ] **Step 3:** Grep the branch for secret-shaped values: `git diff main...HEAD | grep -n -E 'sbp_[A-Za-z0-9]{20,}|sb_secret_|https://[a-z0-9]{20}\.supabase\.co'`. Expected: no output.
- [ ] **Step 4:** Run `git diff --stat main...HEAD`. Expected: only the files named in Tasks 1–6, plus `.gitignore`, `design.md` and this plan.

### Task 8: Prove it in CI, in the design's order

**Gate:** one OK from the owner for the whole sequence: push the branch, open the draft PR, push A, B and C, push the revert. Any other push, such as a fix after an unexpected result, needs a new OK. Before asking, show the owner the sequence and the PR title `ci: gate production releases on database migrations`.

After each push, wait for that commit's CI run to finish before the next push, because `concurrency` cancels a run when a newer push arrives:
```bash
sha=$(git rev-parse HEAD)
gh run list --workflow CI --commit "$sha" --json databaseId --jq '.[0].databaseId'  # retry until it exists
gh run watch <id>
gh run view <id> --json jobs --jq '.jobs[] | "\(.name): \(.conclusion)"'
```
Record each run's URL for the PR body. If a run's result differs from the expected one, stop and report. Don't push a fix without a new OK.

- [ ] **Step 1: Push** with `git push`, then open a **draft** PR with `gh pr create --draft --base main`, using the template, `Closes #91`, the title above and assignee `@me`. Expected: `checks` green, and `migrations` green, with `No migrations to check` in the file check's log and the Supabase steps skipped.
- [ ] **Step 2: Commit A** `test: add a round-trip probe migration without a rollback`. It adds `supabase/migrations/<ts>_round_trip_probe.sql`, with `<ts>` from `date -u +%Y%m%d%H%M%S`. The file creates the table `round_trip_probes` (`id bigint generated always as identity primary key`), turns on row-level security, and creates the function `round_trip_probe_count() returns bigint` (`language sql`). Expected: `migrations` fails at the file check, naming the missing rollback. `checks` stays green (its `supabase start` applies the probe, harmlessly).
- [ ] **Step 3: Commit B** `test: add a probe rollback that leaves a function behind`. It adds `supabase/rollbacks/<same name>`: first line `-- Data loss: yes. Drops the round_trip_probes table.`, then `drop table round_trip_probes;`, and no function drop. Expected: the file check passes, and the round trip fails at the `before` comparison, with `round_trip_probe_count` in the diff.
- [ ] **Step 4: Commit C** `test: drop the probe function in its rollback`. It adds `drop function round_trip_probe_count();`. Expected: the round trip passes, including the second apply.
- [ ] **Step 5: Revert A to C** in one commit: `git revert --no-commit <A>^..<C>`, then `git commit` with `test: remove the round-trip probe`. Expected: `git ls-files supabase/migrations supabase/rollbacks` lists only the two `.gitkeep` files, and CI is green as in Step 1.

### Task 9: Finish

Each of these changes GitHub, so ask the owner before each one:
- [ ] **Tick Done-when 4 and 5 in issue #91.** Show the owner each line before and after, then run `gh issue edit 91 --body-file …`. 1–3 stay unticked.
- [ ] **Fill in the PR body:**
  - how each of Done-when 4 and 5 was checked, with the run links from Task 8;
  - why 1–3 stay unticked: they're proven after the merge, with the owner, by the guide's setup step 6;
  - that the failure test will use a wrong `SUPABASE_ACCESS_TOKEN`, with the wrong password as an optional extra, and a follow-up comment records which secret each test used;
  - the checklist items the PR meets, except the owner's review checkbox.

  Then `gh pr edit`.
- [ ] **Mark the PR ready for review** with `gh pr ready`, then stop for the owner's review.
