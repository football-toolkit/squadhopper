# Clear the npm install warnings we own: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `npm ci` shows no `allowScripts` warning for `unrs-resolver` and no `tsconfck` deprecation.

**Architecture:** A `false` entry in `allowScripts`, and Vite's built-in `resolve.tsconfigPaths` in place of the `vite-tsconfig-paths` plugin.

**Tech Stack:** npm 11.21.3, Node 26 (`fnm use`), Vite 8.3.5, Vitest 5.1.2.

**Spec:** [design.md](design.md). Branch: `75-npm-install-warnings`.

## Global Constraints

- Only the two fixes. No npm `overrides`, and no change for the ESLint `ERESOLVE` warnings.
- Deny `unrs-resolver`, don't approve it. The entry is name-only (`"unrs-resolver": false`).
- Stage by explicit path only. Every commit message ends with the session's `Co-Authored-By` and `Claude-Session` lines.
- Before every commit: `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`. `npm run build` before the PR.

## Review Focus

- `npm ci` from a clean `node_modules` still installs the `@unrs/resolver-binding-*` package for this platform, and `unrs-resolver` loads with the script denied. Lint doesn't prove it: no rule turned on loads the resolver.
- The tests must really resolve `@/…` through the built-in option: check by taking the option out once and seeing them fail.
- `tsconfck` leaves `package-lock.json` along with `vite-tsconfig-paths`.

---

### Task 0: Commit the design and the plan

- [ ] `git add superpowers/75-npm-install-warnings/design.md superpowers/75-npm-install-warnings/plan.md`
- [ ] Commit: `docs: add design and plan for the npm install warnings`

### Task 1: Deny `unrs-resolver`'s install script

**Files:** Modify: `package.json` (`allowScripts`).

- [ ] **Step 1:** `npm install-scripts deny unrs-resolver`. Expected: `allowScripts` gains `"unrs-resolver": false`, and `package-lock.json` doesn't change.
- [ ] **Step 2:** `rm -rf node_modules && npm ci`. Expected: no `install-scripts` warning, and `node_modules/@unrs/resolver-binding-linux-x64-gnu` exists.
- [ ] **Step 3:** `node -e "require('unrs-resolver')"` loads the binding, and `npm run lint` passes.
- [ ] **Step 4:** `npm run format:check`, then commit `git add package.json`, `chore: deny the unrs-resolver install script`

### Task 2: Replace `vite-tsconfig-paths` with Vite's built-in option

**Files:** Modify: `package.json`, `package-lock.json`, `vitest.config.mts`.

- [ ] **Step 1:** `npm uninstall vite-tsconfig-paths`. Expected: it leaves `devDependencies`, and `grep -c tsconfck package-lock.json` prints `0`.
- [ ] **Step 2:** In `vitest.config.mts`, remove the `vite-tsconfig-paths` import, make `plugins: [react()]`, and add `tsconfigPaths: true` to `resolve`, above `alias`.
- [ ] **Step 3: Prove it matters.** Take `tsconfigPaths: true` out, run `npm test`, and see the `@/…` imports fail to resolve. Put it back.
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5:** `rm -rf node_modules && npm ci`. Expected: no `tsconfck` deprecation, and no `install-scripts` warning.
- [ ] **Step 6:** Run the pre-commit checks, then commit `git add package.json package-lock.json vitest.config.mts`, `chore: resolve tsconfig paths in tests without a plugin`

### Task 3: Verify and open the PR

- [ ] `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` and `npm run build` pass.
- [ ] Rename the branch: `git branch -m 75-npm-install-warnings`. The repository owner asked for this, as an exception to AGENTS.md's "never rename the branch": the worktree started on `worktree-75-npm-install-warnings`. The rename happened before Task 0, so the branch isn't linked to #75 the way `gh issue develop` links one. The PR links the issue with `Closes #75`.
- [ ] Ask the repository owner before pushing and opening the PR.
- [ ] Tick the issue's 'Done when' items that the change meets (`gh issue edit`). The Vercel build log item is checked on the preview build after the push.
- [ ] Open the PR with `.github/pull_request_template.md`, title `chore: clear the npm install warnings we own`, body `Closes #75`, and note how each 'Done when' item was checked.
