# Show the hand cursor on buttons: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Buttons that can be clicked show the hand cursor; disabled and busy buttons don't.

**Architecture:** One base style in `src/app/globals.css`, an end-to-end spec that reads the computed cursor in a real browser, and a section in the design guide.

**Tech Stack:** Tailwind CSS 4.3.5, Base UI 1.9.0 through shadcn/ui, Playwright 1.65.1.

**Spec:** [design.md](design.md). Branch: `78-button-pointer-cursor`.

## Global Constraints

- Never edit `src/components/ui/`.
- The selector excludes both `:disabled` and `[aria-disabled="true"]`.
- End-to-end tests find elements by role and name, with names from `src/lib/messages/auth.ts`.
- Stage by explicit path only. Every commit message ends with the session's `Co-Authored-By` and `Claude-Session` lines.
- Before every commit: `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`. `npm run build` before the PR.

## Review Focus

- A busy button must lose the hand even though `disabled:pointer-events-none` hides it from hover: the check reads the computed style, not a hover.
- A Base UI button with `focusableWhenDisabled` has no `disabled` attribute, only `aria-disabled="true"`: covered by the injected-element test in Task 1.
- `aria-disabled="false"` must still show the hand: the selector matches only `"true"`. Covered by adding `<button aria-disabled="false">` to the injected-element test.
- Held requests must not end the shared saved session: the spec logs in fresh and aborts held requests instead of letting them through.

---

### Task 0: Commit the design and the plan

- [ ] `git add superpowers/78-button-pointer-cursor/design.md superpowers/78-button-pointer-cursor/plan.md`
- [ ] Commit: `docs: add design and plan for the button cursor`

### Task 1: The pointer cursor (TDD)

**Files:**
- Test: `e2e/buttons.spec.ts` (new)
- Modify: `src/app/globals.css` (the `@layer base` block)

- [ ] **Step 1: Write the failing spec.** `test.use({ storageState: { cookies: [], origins: [] } })` (a held logout must never touch the shared session). Tests, each asserting with `toHaveCSS("cursor", …)`:
  - `Log in shows the hand, and doesn't while logging in`: on `/login`, fill `TEST_USER`, expect `pointer`. Route `**/login` so a POST is held (keep the `route`, `continue()` other methods), click, expect the button named `authMessages.loggingIn` not to have `pointer`, then `route.abort()`.
  - `Log out shows the hand, and doesn't while logging out`: `logIn(page)`, expect Log out `pointer`. Hold `**/logout`, click, expect the button named `authMessages.loggingOut` not to have `pointer`, then `route.abort()`.
  - `the error popup's close button shows the hand`: log in with `UNAVAILABLE_EMAIL`, expect the popup's close button (role `button`, name `authMessages.close`, `includeHidden: true` as in `login.spec.ts`) to have `pointer`.
  - `buttons marked aria-disabled don't show the hand`: on `/login`, append `<button aria-disabled="true">A</button>`, `<div role="button" aria-disabled="true">B</div>`, `<button aria-disabled="false">C</button>` and `<div role="button">D</div>` to `body`; expect A and B not `pointer`, C and D `pointer`.
- [ ] **Step 2: Run it and see it fail.** `npx playwright test e2e/buttons.spec.ts --project=chromium`. Expected: the `pointer` checks fail with `default`.
- [ ] **Step 3: Add the rule** from design.md to `@layer base` in `src/app/globals.css`.
- [ ] **Step 4: Run it and see it pass**, then the whole end-to-end suite.
- [ ] **Step 5: Commit** `git add e2e/buttons.spec.ts src/app/globals.css`, `fix: show the hand cursor on buttons that can be clicked`

### Task 2: The design guide

**Files:** Modify: `docs/reference/design-guide.md`.

- [ ] Add a "Button cursor" section after "Header button": buttons that can be clicked show `cursor: pointer`, set once in `globals.css`'s base layer (Tailwind v4 no longer does it); disabled ones (`disabled` or `aria-disabled="true"`) don't; never add `cursor-pointer` to a single button.
- [ ] In "Waiting button", add: shows no hand cursor.
- [ ] `git add docs/reference/design-guide.md`, commit `docs: add the button cursor rule to the design guide`

### Task 3: Verify and open the PR

- [ ] Run all five checks and the end-to-end suite.
- [ ] Open the PR with `.github/pull_request_template.md`, `Closes #78`, noting how each expected behavior was checked.
