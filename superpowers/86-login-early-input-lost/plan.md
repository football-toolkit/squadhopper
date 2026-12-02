# Keep text typed before the login screen loads: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** What's in the login fields when Log in is pressed is what gets checked and sent, however early it was typed.

**Architecture:** Uncontrolled inputs read with `FormData` on submit, guarded by an end-to-end test that types before hydration.

**Tech Stack:** React 19.3.1, Next.js 16.4.6, Playwright 1.65.1, Vitest.

**Spec:** [design.md](design.md). Branch: `86-login-early-input-lost`.

## Global Constraints

- Texts come from `messages/en.json`; end-to-end tests find elements by role and name.
- Never edit `src/components/ui/`.
- Stage by explicit path only. Every commit message ends with the session's `Co-Authored-By` and `Claude-Session` lines.
- Before every commit: `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`. `npm run build` before the PR.

## Review Focus

- Typing after hydration still clears that field's message (the `onChange` stays).
- After a wrong password, the password field is empty and the email kept; after "unavailable", both are kept.
- While busy, the fields stay disabled, and a second press does nothing.
- Leading/trailing spaces in the email are handled by `validateLogin` exactly as before (it gets the same raw strings).

---

### Task 0: Commit the design and the plan

- [ ] `git add superpowers/86-login-early-input-lost/design.md superpowers/86-login-early-input-lost/plan.md`
- [ ] Commit: `docs: add design and plan for keeping early login input`

### Task 1: Read the fields on submit (TDD)

**Files:** Test: `e2e/login.spec.ts`. Modify: `src/app/login/field.tsx`, `src/app/login/login-form.tsx`.

**Interfaces:** `Field` props: remove `value`; add `name: string`. `LoginForm` passes `name="email"` and `name="password"`.

- [ ] **Step 1: Write the failing test** `an email typed before the page has loaded is kept` in `e2e/login.spec.ts`: route `**/_next/static/**/*.js` to wait on a promise; `page.goto("/login", { waitUntil: "domcontentloaded" })`; fill `TEST_USER.email` and `${TEST_USER.password}-wrong`; release the scripts; click Log in; expect the `alertdialog` (`includeHidden: true`) to contain `messages.Login.errors.invalid_credentials`, and `messages.Login.emailMissing` not to be visible.
- [ ] **Step 2: Run it and see it fail.** Expected: no popup; "Enter your email" shown.
- [ ] **Step 3: Make the fields uncontrolled** as the design says.
- [ ] **Step 4: Run it and see it pass**, then the unit tests and the whole end-to-end suite.
- [ ] **Step 5: Commit** `git add e2e/login.spec.ts src/app/login/field.tsx src/app/login/login-form.tsx`, `fix: keep login input typed before the page has loaded`

### Task 2: Verify and open the PR

- [ ] Run all five checks and the end-to-end suite.
- [ ] Open the PR with `.github/pull_request_template.md`, `Closes #86`, noting how each expected behavior was checked.
