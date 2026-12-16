# How to take a change from idea to merge

This guide walks one change from an idea to a merged pull request. The rules themselves live in [AGENTS.md](../../AGENTS.md), and they apply to people and coding agents alike. This page puts them in order.

## The flow

```mermaid
flowchart TD
    A["Issue: type and Slug"] --> B["Branch from the issue"]
    B --> C{"Feature?"}
    C -->|"yes"| D["OpenSpec: explore (optional), propose"]
    C -->|"no"| E["Superpowers: design, plan, build"]
    D --> E
    E --> F{"Feature?"}
    F -->|"yes"| G["OpenSpec archive"]
    F -->|"no"| H["Pull request"]
    G --> H
    H -->|"CI green, owner reviewed and ticked the checkbox"| I["Squash merge"]
```

## Steps

1. **Open an issue.** Pick its type (see [Feature, Task and Bug](#feature-task-and-bug)) and fill in its form, including the Slug. An agent drafts the title, type and body, shows them to the repository owner, and then runs:

   ```bash
   gh issue create --type <Type> --title "…" --body-file <file> --assignee @me
   ```

2. **Create the branch from the issue.** Start from an up-to-date `main`. After the owner agrees, create the branch from the issue, named after the [change key](#the-change-key), so GitHub links them. Then check that you're on it:

   ```bash
   git switch main && git pull
   gh issue develop <number> --name <key> --checkout
   git branch --show-current
   ```

3. **Features: write the business change.** Describe the new behavior as an OpenSpec change named after the change key. One active change at a time, across the whole repo: never two Feature branches with an open OpenSpec change.
   1. *Optional:* run `/opsx:explore` to settle open business questions first.
   2. Run `/opsx:propose` with the change key as the change name. It writes the proposal, specs, design and tasks, all in business language. For a Feature that adds or changes screens, the design also holds its flows (see [Screen design](#screen-design)).
   3. The owner reviews the proposal, specs, design and tasks before anything is built.
4. **Design, plan and build with Superpowers.** For a Feature, start with `/opsx:apply`, which hands the change to Superpowers. Superpowers saves the design and the plan in `superpowers/<key>/design.md` and `plan.md`, and asks the owner to approve each one before going on. For a Feature that adds or changes screens, build them from the design system (see [Screen design](#screen-design)). Add an ADR in the same PR when the change makes a significant choice, about the code or about how we work. A choice is significant when the change chose between real alternatives, and it's costly to undo or someone will later ask why (see [Decisions](../explanation/decisions/README.md)).
5. **Features: archive the OpenSpec change** with `/opsx:archive`, so the spec describes what the app now does. Commit the archive on its own, after all other commits, as the last commit before the pull request. Then run `openspec validate --specs`, and the owner reviews the `openspec/specs/` diff.
6. **Commit.** Write the message as a Conventional Commit (see the Commits section of [AGENTS.md](../../AGENTS.md)).
7. **Open the pull request.** Before opening the PR, tick each 'Done when' item in the issue (the Acceptance criteria, for a Feature) that the change meets (with `gh issue edit`), and note in the PR body how each was checked. Don't merge with unticked items: finish them or remove them with a reason. Ask the owner before pushing and before opening it. Use the pull request template, and link the issue with `Closes #<issue-number>`. A later Task adds a CI check that the branch, the Superpowers folder and the OpenSpec change all use the issue's key.
8. **The owner reviews the pull request, and its preview if the app changed.** When a pull request changes what the app shows or does, the owner reviews its Vercel preview before merging. The Vercel bot comments the preview link on the pull request. Open it, log in to Vercel, and check that the change works as it will in production, at phone (390 px) and desktop (1280 px) widths. The preview needs the owner's Vercel login, which an agent doesn't have, so an agent can't do this step and never claims it's done. Docs-only and workflow pull requests skip the preview. See [Set up Vercel](set-up-vercel.md).

   Once the owner has reviewed the pull request, and its preview if the app changed, they tick the owner's review checkbox at the end of the pull request checklist, on GitHub. Every pull request that uses the template has it, docs-only and workflow ones too. Dependabot pull requests don't use the template. An agent never ticks it.
9. **Squash-merge** once CI is green, the owner has reviewed the preview if the app changed, and the pull request checklist is complete, including the owner's review checkbox. CI runs typecheck, lint, format check, tests, build and the [end-to-end tests](#end-to-end-tests) on every pull request into `main`, and the `main` ruleset blocks merging until they pass and the branch is up to date. CI's `migrations` job also checks the database migrations and round-trips their rollbacks (see [Change the database](database-migrations.md)). Merging deploys `main` to production (unless production is rolled back, see [Set up Vercel](set-up-vercel.md#roll-back-production)): the build goes live once the migrate check passes, and the issue closes on its own.

## Feature, Task and Bug

| Type | When | Path |
| --- | --- | --- |
| **Feature** | It changes what the app does: its business spec changes. | Issue → branch → OpenSpec change → Superpowers → OpenSpec archive → PR → merge |
| **Bug** | The app doesn't do what its spec says. | Issue → branch → Superpowers → PR → merge |
| **Task** | Everything else: the spec doesn't change, and there's no defect. | Issue → branch → Superpowers → PR → merge |

A Bug skips OpenSpec because the spec is already right: the fix brings the app back in line with it.

## Screen design

This is the design step for a Feature that adds or changes screens. Other changes skip it. Screens are designed in code, from the design system, and reviewed on the preview. Why: [ADR 0013](../explanation/decisions/0013-design-screens-in-code.md).

1. **Flows.** The Feature's OpenSpec design describes the screens and the user's path between them, as Mermaid diagrams. Label them in business language, like the rest of the OpenSpec design.
2. **Wireframe, only if the layout is unclear.** The agent or the owner can call for one. The agent sketches it as a Claude Design artifact, and the owner agrees it. It settles layout only, not colors or spacing, and it isn't stored as a source.
3. **Build from the design system.** Take colors and fonts only from the theme variables in `src/app/globals.css`, spacing and type sizes only from the theme's scales (Tailwind's defaults, unless `globals.css` overrides them), and components from shadcn/ui. No one-off colors, fonts or spacing, such as `p-[13px]`, `text-[#123456]` or `bg-red-500`. This covers the code we write for screens, not what `npx shadcn add` generates. The [design guide](../reference/design-guide.md) lists the tokens, the type scale and the page layout.
4. **Review on the preview.** The owner reviews the screens on the pull request's Vercel preview (step 8).

| Step | When | Who |
| --- | --- | --- |
| Flows | Written with `/opsx:propose`, reviewed with the rest of the change | Agent writes, owner reviews |
| Wireframe, if needed | Before the owner finishes reviewing the OpenSpec change | Agent sketches, owner agrees |
| Build from the design system | During Superpowers | Agent |
| Review on the preview | After the pull request opens (step 8) | Owner |

## End-to-end tests

The end-to-end tests in `e2e/` open the production build in real browsers, Chromium and WebKit (Safari's engine), and check the pages' layout, navigation, logging in and logging out. CI runs them on every pull request, in the `checks` job, after the build. Why: [ADR 0015](../explanation/decisions/0015-test-screens-end-to-end-with-playwright-in-ci.md).

### Read a failed run

1. On the pull request, open the failed `checks` run. Each failed test shows as an annotation, with the file, the test name and the assertion that failed. The layout tests start each failure message with the rule that broke, such as "the pitch doesn't touch the card", followed by the measured positions.
2. For more, open the run's summary page and download the `playwright-report` artifact. It's kept for 14 days.
3. Unzip it, and open the report:

   ```bash
   npx playwright show-report <unzipped-folder>/playwright-report
   ```

4. Open a failed test, then its trace. The trace shows each step, the page as it looked at that moment, the console and the network requests. You can also drop the test's `trace.zip` (in the `test-results/` folder) onto https://trace.playwright.dev, which opens it in the browser without uploading it.

### Run them locally (optional)

CI always runs the end-to-end tests, so running them locally is never required. WebKit needs system libraries, which the first command installs with apt:

```bash
npx playwright install --with-deps chromium webkit
npm run test:e2e
```

Locally, the tests read `.env.local` (copy `.env.example` to create it), so `APP_ENV=local` and they log in against the mock. In CI they log in against a temporary Supabase, started from `supabase/config.toml` ([ADR 0019](../explanation/decisions/0019-test-login-against-a-temporary-supabase-in-ci.md)).

The tests build the app and start it on port 3100, so a running `npm run dev` doesn't get in the way. Run one browser with `npm run test:e2e -- --project=webkit`.

### Flaky tests

A flaky test fails and then passes with no change. Fix it, or open an issue for it right away. Never re-run CI until it passes: that hides a real problem, in the test or in the app. That's also why the tests have no retries.

## The change key

Every change has one key, `<issue-number>-<slug>`. The slug comes from the issue's Slug field: 2–4 words, in kebab-case. Once the branch exists, read the key from it with `git branch --show-current` instead of typing it again.

Never rename the branch. If the key is wrong, delete the branch and recreate it before any work starts. If the slug is what's wrong, fix the issue's Slug first.

| Where | Example for Feature #42, Slug `short-change-name` |
| --- | --- |
| Branch | `42-short-change-name` |
| Superpowers folder | `superpowers/42-short-change-name/` |
| OpenSpec change | `openspec/changes/42-short-change-name/` |

One search for the key finds everything about a change. Why we work this way: [ADR 0006](../explanation/decisions/0006-one-key-per-change.md).

## Dependency updates

Every week, Dependabot opens pull requests that update the npm packages and the pinned GitHub Actions, titled `chore: bump …`. It also opens security update pull requests whenever an alert has a fix. The same rules apply to both version updates and security updates:

- They need no issue, change key, Superpowers folder or pull request checklist.
- The owner reviews each one and squash-merges it once CI is green.
- If one fails CI and needs code or config changes beyond the bump, the owner closes it and opens a Task for the upgrade, which then follows the normal flow. Never push to a Dependabot branch.
- If one is behind `main`, the owner comments `@dependabot rebase` on it. Don't use GitHub's "Update branch" button: once anyone else pushes to a Dependabot branch, Dependabot stops rebasing and refreshing that pull request.

Why we work this way: [ADR 0010](../explanation/decisions/0010-merge-dependabot-prs-without-an-issue.md).

## Big work

Split the work when it has more than one independently useful outcome, won't fit in one reviewable pull request, or touches several independent parts.

1. Open a parent issue. It gets no branch and no pull request. A parent issue takes the type of its overall outcome: Feature if the work as a whole changes what the app does, otherwise Task. Its Slug names the overall work, but no branch uses it.
2. Create each sub-issue under it:

   ```bash
   gh issue create --parent <number> --type <Type> --title "…" --body-file <file> --assignee @me
   ```

3. Take each sub-issue through the normal flow. Its pull request closes only that sub-issue.
4. Close the parent by hand when the last sub-issue's pull request merges.

## The gh version

`gh issue create --type` and `--parent` need a recent gh CLI. gh 2.45.0 doesn't have them, but 2.102.0 does. To check yours, run `gh issue create --help`.

## Where next

- 📋 The rules: [AGENTS.md](../../AGENTS.md)
- 💡 Why one key per change: [ADR 0006](../explanation/decisions/0006-one-key-per-change.md)
- 💡 Why business specs with OpenSpec: [ADR 0007](../explanation/decisions/0007-write-business-specs-with-openspec.md)
- 💡 Why Dependabot PRs skip the issue: [ADR 0010](../explanation/decisions/0010-merge-dependabot-prs-without-an-issue.md)
- 💡 Why screens are designed in code: [ADR 0013](../explanation/decisions/0013-design-screens-in-code.md)
- 💡 Why end-to-end tests with Playwright in CI: [ADR 0015](../explanation/decisions/0015-test-screens-end-to-end-with-playwright-in-ci.md)
- 🛠️ Deploys and previews: [Set up Vercel](set-up-vercel.md)
- 📚 The look and its tokens: [Design guide](../reference/design-guide.md)
- ⬆️ [How-to guides](README.md)
- 🏠 [Docs home](../README.md)
