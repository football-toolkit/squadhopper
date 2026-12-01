# Move screen texts into translatable message files: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every text the screens show comes from `messages/en.json` through next-intl, with no visible change, no locale in the URL, and the pages still static.

**Architecture:** next-intl without i18n routing. `src/i18n/request.ts` returns the fixed locale `en` and the messages, the plugin in `next.config.ts` finds it, and `<NextIntlClientProvider>` in the root layout passes all messages to Client Components. Sync components call `useTranslations`, and `generateMetadata` calls `getTranslations`. The `AppConfig` augmentation in `src/i18n/global.ts` types the keys.

**Tech Stack:** Next.js 16.4.6 (`cacheComponents`), React 19.3, TypeScript 5.9, next-intl 4.16.2 (exact), Vitest 5 + Testing Library (jsdom), Playwright 1.65, npm 11.20.0 on Node 26.

**Spec:** [design.md](design.md) (approved by the owner on 2026-12-01) and issue #64. Branch: `64-i18n-messages`. Execution: native, as the owner asked.

## Global Constraints

- **Version:** `next-intl` exactly `4.16.2`, the latest 4.x on 2026-12-01 (`.npmrc` has `save-exact=true`). If a later 4.x is out when Task 1 starts, use it only if Task 4's build and 404 checks pass on it. Otherwise pin 4.16.2 and say so in the PR.
- **Install scripts:** `"allowScripts": { "@swc/core": false, "@parcel/watcher": false }` in `package.json`. Leave `unrs-resolver` uncovered (#75).
- **This machine:** install only project dependencies (`npm ci`, `npm install`). No Playwright browsers or other tools. Never run `npm run test:e2e`. `npx playwright test --list` is allowed, because it starts nothing. CI runs the end-to-end tests.
- **No visible change:** the same words, line breaks, highlighted words, page titles and accessible names as on `main`. The messages are exactly the design's `messages/en.json`.
- **Static pages:** `src/i18n/request.ts` reads no cookie, header or URL. `/`, `/login` and `/_not-found` stay static (○), and `not-found.tsx`'s component stays synchronous.
- **No text from the server:** `logIn` returns codes only, and `/logout` a status only.
- **Unchanged:** `src/proxy.ts`, `src/lib/app-name.ts`, `src/components/ui/`, accepted ADRs and earlier `superpowers/` folders.
- **The project name** appears only in `README.md` and `src/lib/app-name.ts`. Messages take `{appName}`, passed as `APP_NAME`.
- **Tests:** unit tests in a `__tests__/` folder next to the file, named after it. Find elements by role and name. Keep the rich-heading names ("All your matches in one place.", "404 Page not found.") and `"Coming soon"` as literals.
- **Before every commit:** `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` and `npm run build`. All must pass.
- **Commits:** Conventional Commits, with a first line of at most 72 characters, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Stage by explicit path only. After each commit, show the owner only `git show --stat`.
- **GitHub:** ask before every push and every `gh` command that changes GitHub. Show the exact before and after lines before any `gh issue edit` or `gh pr edit`. Never tick the owner's review checkbox. Assign the PR to `spanciuc`.

## Review Focus

Inputs and conditions the design implies but that the existing tests don't cover, most likely to bite first. Each one is pinned by a test or a check in the task named.

1. **The provider stops sending all messages**, for example someone adds `messages={pick(…)}`. Then the login form, the logout button and the popup's Close button show keys instead of text. The layout test checks that the provider has no props besides `children` (Task 1).
2. **ICU quoting eats an apostrophe.** "doesn't" and "Can't" must print as written, through the translator and not only as raw JSON (Task 1, `en.test.ts`, which formats through `createTranslator`).
3. **The 404 title is lost on the real 404 response,** for example because `generateMetadata` fails in the not-found boundary. The e2e not-found spec checks the page title on the 404 response (Task 3). Task 4 checks it locally with `next start`.
4. **Rich text changes the whitespace,** for example "All your matchesin". The heading-name tests cover the accessible name (Task 2). Task 4 compares the prerendered HTML with `main`.
5. **A page turns dynamic** because the request config, or anything else, reads the request. Task 4 checks the build output, and `request.test.ts` checks that the config ignores its argument (Task 1).

---

### Task 0: Commit the plan

- [ ] **Step 1:** Set the design's status to "approved by the owner on 2026-12-01". Run `git add superpowers/64-i18n-messages/plan.md superpowers/64-i18n-messages/design.md`, commit `docs: add the plan for moving screen texts into messages`, and push. Then stop for the owner's review of the plan.

---

### Task 1: next-intl with one fixed locale, and the messages file

**Files:**
- Modify: `package.json`, `package-lock.json`, `next.config.ts`, `src/app/layout.tsx`
- Create: `messages/en.json`, `src/i18n/request.ts`, `src/i18n/global.ts`
- Test: `src/i18n/__tests__/request.test.ts`, `messages/__tests__/en.test.ts`, `src/app/__tests__/layout.test.tsx`

**Interfaces:**
- Produces:
  - `messages/en.json`, exactly the JSON block under "`messages/en.json`" in the design: namespaces `Common`, `Home`, `NotFound`, `Login`, `Logout`.
  - `src/i18n/request.ts`: `export default getRequestConfig(async () => ({ locale: "en", messages }))`.
  - `src/i18n/global.ts`: `declare module "next-intl" { interface AppConfig { Locale: "en"; Messages: typeof messages } }`, with a type-only import of `../../messages/en.json`.

- [ ] **Step 1: Install.** Check `npm view next-intl dist-tags`. Then `npm install --save-exact next-intl@4.16.2` (or the later 4.x, see Global Constraints), followed by `npm install-scripts deny @swc/core @parcel/watcher`. Expected: `package.json` has `"next-intl": "4.16.2"` and the two `false` entries under `allowScripts`. `npm ci` then prints an install-scripts warning that names `unrs-resolver` but neither denied package.
- [ ] **Step 2: Write the failing tests.**
  - `messages/__tests__/en.test.ts`, which formats through `const t = createTranslator({ locale: "en", messages })`:
    - `"the login error messages are the agreed texts"`: `t("Login.errors.invalid_credentials")` is `"Wrong email or password."`, and `t("Login.errors.unavailable")` is `"Can't log in right now. Try again in a few minutes."`.
    - `"the field messages are the agreed texts"`: `Login.emailMissing` is `"Enter your email"`, `Login.emailInvalid` is `"Enter a valid email address"`, and `Login.passwordMissing` is `"Enter your password"`.
    - `"the logout error message is the agreed text"`: `t("Logout.logOutFailed")` is `"Can't log out right now. Try again."`.
    - `"apostrophes print as written"`: `t("NotFound.lead")` is `"This page doesn't exist or has moved."`.
  - `src/i18n/__tests__/request.test.ts`: `vi.mock("next-intl/server", () => ({ getRequestConfig: (fn: unknown) => fn }))`. Test `"the request config is always English with every message"`: calling the default export with `{} as never` resolves to `{ locale: "en", messages }`, where `messages` is the default import of `messages/en.json` (`toEqual`).
  - `src/app/__tests__/layout.test.tsx`, a new test `"the body wraps the page, the popups and the bfcache reload in the messages provider"`. Take `body` as the `html` element's `props.children`. Its only child has `type === NextIntlClientProvider`, its props have no key other than `children`, and those children are the page, `<ErrorToaster />` and `<BfcacheReload />`, in that order.
- [ ] **Step 3: Run them to make sure they fail.** Run `npx vitest run messages src/i18n src/app/__tests__/layout.test.tsx`. Expected: FAIL, because `messages/en.json` and `../request` don't exist and the layout has no provider.
- [ ] **Step 4: Implement the setup.** Write `messages/en.json`, `src/i18n/request.ts` (with a comment that the locale is fixed and the file must read nothing from the request, or the pages stop being static) and `src/i18n/global.ts`. In `next.config.ts`, `import createNextIntlPlugin from "next-intl/plugin"` and `export default createNextIntlPlugin()(nextConfig);`, keeping the existing options and comments. In `src/app/layout.tsx`, use `<body><NextIntlClientProvider>{children}<ErrorToaster /><BfcacheReload /></NextIntlClientProvider></body>`, with no props.
- [ ] **Step 5: Scripts.** In `package.json`, add `messages` after `src` in `lint`, `format` and `format:check`. Run `npm run format`.
- [ ] **Step 6: Run the tests to make sure they pass.** Run the same Vitest command. Expected: PASS. Then run the five checks. Expected: all pass, and `npm run build` lists `/`, `/login` and `/_not-found` as ○.
- [ ] **Step 7: Commit.**
  ```bash
  git add package.json package-lock.json next.config.ts src/app/layout.tsx src/app/__tests__/layout.test.tsx messages/en.json messages/__tests__/en.test.ts src/i18n/request.ts src/i18n/global.ts src/i18n/__tests__/request.test.ts
  git commit -m "chore: set up next-intl with one fixed locale"
  ```

---

### Task 2: Screens and components read their texts from the messages

**Files:**
- Create: `src/i18n/__tests__/render-with-messages.tsx`, a helper rather than a test, like `src/lib/auth/__tests__/memory-jar.ts`
- Modify: `src/app/page.tsx`, `src/app/not-found.tsx`, `src/app/login/page.tsx`, `src/app/login/login-form.tsx`, `src/components/logout-button.tsx`, `src/components/error-toaster.tsx`, `src/components/app-header.tsx`
- Test: `src/app/__tests__/page.test.tsx`, `src/app/__tests__/not-found.test.tsx`, `src/app/login/__tests__/page.test.tsx`, `src/app/login/__tests__/login-form.test.tsx`, `src/components/__tests__/logout-button.test.tsx`, `src/components/__tests__/error-toaster.test.tsx`, `src/components/__tests__/app-header.test.tsx`

**Interfaces:**
- Consumes: `messages/en.json` and the `AppConfig` types from Task 1.
- Produces, in `src/i18n/__tests__/render-with-messages.tsx`:
  - `renderWithMessages(ui: ReactElement): RenderResult` renders `ui` inside `<NextIntlClientProvider locale="en" messages={messages}>`.
  - `t`, which is `createTranslator({ locale: "en", messages })`, for texts with `{appName}`.
  - `nextIntlServerMock`, which is `{ getTranslations: async (namespace) => createTranslator({ locale: "en", messages, namespace }) }`, typed so that the pages' calls type-check. Tests use it as `vi.mock("next-intl/server", async () => (await import("@/i18n/__tests__/render-with-messages")).nextIntlServerMock)`.
- Produces: `generateMetadata(): Promise<Metadata>` in `src/app/not-found.tsx` and `src/app/login/page.tsx`, replacing their `metadata`.

- [ ] **Step 1: Write the failing tests.**
  - `not-found.test.tsx`: mock `next-intl/server` with `nextIntlServerMock`. `"the 404 page has its own title, built from the app name"` checks `(await generateMetadata()).title` is `` `Page not found · ${APP_NAME}` ``.
  - `login/__tests__/page.test.tsx`: the same mock. `"the title names the screen and the app"` checks `(await generateMetadata()).title` is `` `Log in · ${APP_NAME}` ``.
  - Everywhere else, the assertions stay as they are. Each `render(…)` of a component that uses texts becomes `renderWithMessages(…)`, and each `authMessages.X` becomes `messages.Login.X`, `messages.Logout.X` or `messages.Common.close`. App-header and error-toaster find the link with `t("Common.homeLink", { appName: APP_NAME })` and the Close button with `messages.Common.close`. The rich-heading names and `"Coming soon"` stay literal.
- [ ] **Step 2: Run them to make sure they fail.** Run `npm test`. Expected: the two title tests FAIL, because `generateMetadata` isn't exported yet. The rest still pass against today's code, and that is the safety net for the switch.
- [ ] **Step 3: Switch the screens**, as in the design's "Screens and components" table:
  - `page.tsx` uses `useTranslations("Home")`, with `t.rich("heading", { br, highlight })` and `t("lead")`.
  - `not-found.tsx` uses `useTranslations("NotFound")` in the synchronous component, keeping its comment. `generateMetadata` uses `getTranslations("NotFound")`, with `t("title", { appName: APP_NAME })`.
  - `login/page.tsx` uses `useTranslations("Login")` for `tagline` and `signUpsClosed`. `generateMetadata` uses `Login.title`.
  - `login-form.tsx` uses `useTranslations("Login")`, including `t(errors.email)`, `t(errors.password)` and `` t(`errors.${code}`) ``.
  - `logout-button.tsx` uses `useTranslations("Logout")`.
  - `error-toaster.tsx`: `ErrorList` uses `useTranslations("Common")` and `aria-label={t("close")}`. `showError(message: string)` doesn't change.
  - `app-header.tsx` uses `useTranslations("Common")` and `aria-label={t("homeLink", { appName: APP_NAME })}`.
  - The rich tag map is `br: () => <br />` and `highlight: (chunks) => <span className="text-primary">{chunks}</span>`. It's a `const` in each of the two pages (my call: two uses don't justify a shared module).
- [ ] **Step 4: Run the tests to make sure they pass.** Run `npm test`. Expected: PASS. `grep -rn "authMessages" src --include=*.tsx | grep -v src/lib/messages` finds nothing.
- [ ] **Step 5: Checks.** Run the five checks. Expected: all pass, and the build still lists the three pages as ○.
- [ ] **Step 6: Commit.** Stage the helper, the seven source files and the seven test files listed above, then commit `refactor: read screen texts from messages/en.json`.

---

### Task 3: End-to-end specs read the messages, and `src/lib/messages/` goes

**Files:**
- Modify: `e2e/login.spec.ts`, `e2e/logout.spec.ts`, `e2e/helpers/log-in.ts`, `e2e/header.spec.ts`, `e2e/not-found.spec.ts`
- Delete: `src/lib/messages/auth.ts`, `src/lib/messages/__tests__/auth.test.ts`, and so the folder

**Interfaces:**
- Consumes: `messages/en.json`, imported in the specs as `import messages from "../messages/en.json"` (or `../../messages/en.json` from `helpers/`).

- [ ] **Step 1: Switch the imports.** In `login.spec.ts`, `logout.spec.ts` and `helpers/log-in.ts`, replace `authMessages.X` with `messages.Login.X`, `messages.Logout.X` or `messages.Common.close`. In `header.spec.ts`, build the link name with `createTranslator({ locale: "en", messages })("Common.homeLink", { appName: APP_NAME })`. If next-intl won't load under Playwright (Step 3 shows it), keep `` `${APP_NAME} home` `` and say so in the PR.
- [ ] **Step 2: Extend `not-found.spec.ts`.** Take "Back to home" from `messages.NotFound.backHome`. In the 404 loop, add `await expect(page).toHaveTitle(<NotFound.title with appName>)`, built the same way as the header link name (Review Focus 3). The heading patterns stay.
- [ ] **Step 3: Check that the specs load.** Run `npx playwright test --list`. Expected: every spec is listed with no import error. Don't run the tests.
- [ ] **Step 4: Delete** `src/lib/messages/` with `git rm`. Expected: `grep -rn "lib/messages\|authMessages" src e2e` finds nothing.
- [ ] **Step 5: Checks.** Run the five checks. Expected: all pass. `npm test` runs three fewer tests, those of `auth.test.ts`, which `en.test.ts` already covers.
- [ ] **Step 6: Commit.** Stage the five e2e files (the deletions are already staged by `git rm`), then commit `refactor: read e2e texts from en.json and remove src/lib/messages`.

---

### Task 4: Check that nothing changed for the reader

No commit. Each step's output goes into the PR body.

- [ ] **Step 1: Static pages.** Run `npm run build`. Expected: `/`, `/login` and `/_not-found` are ○, and `/logout` is ƒ.
- [ ] **Step 2: The 404.** Run `APP_ENV=local npx next start -p 3200`, then `curl -s -o /dev/null -w "%{http_code}" -b mock-session=1 http://localhost:3200/does-not-exist`. Expected: `404`, and the body contains `<title>Page not found · SquadHopper</title>` and `aria-label="SquadHopper home"`. Stop the server by its PID.
- [ ] **Step 3: Reads as before.** Build `main` in a throwaway `git worktree add` under the scratchpad (with `npm ci` there), and extract the text, the `<title>` and every `aria-label` from `.next/server/app/index.html`, `login.html` and `_not-found.html`, on `main` and on the branch. Expected: no difference. Remove the worktree afterwards with `git worktree remove`.
- [ ] **Step 4: Typecheck guard.** As a throwaway edit, remove `Login.errors.unavailable` from `en.json` and add `t("nope")` in `logout-button.tsx`. Run `npm run typecheck`. Expected: two errors, one for each change. Revert both with `git checkout -- messages/en.json src/components/logout-button.tsx`, and check that `git status` is clean.
- [ ] **Step 5: No text left in the code.** Run `grep -rnE '>[^<{}]*[A-Za-z]{2,}[^<{}]*<|(aria-label|title|placeholder)="' src --include=*.tsx | grep -v -e __tests__ -e src/components/ui/`. Expected: no screen text. The pattern is loose, so check each hit by hand.
- [ ] **Step 6: Install scripts.** Run `npm ci`. Expected: the install-scripts warning names only `unrs-resolver`.

---

### Task 5: The messages rule and the docs

**Files:**
- Modify: `AGENTS.md`, `docs/explanation/architecture.md`, `docs/reference/design-guide.md`

- [ ] **Step 1: `AGENTS.md`.** Under Code, add the rule quoted under "Rules, docs and the ADR" in the design, word for word. In Commands, change `lint` and `format` to "`src/`, `messages/`, `e2e/` and the config files".
- [ ] **Step 2: `architecture.md`.** Make these edits:
  - Add a row to the "Where code runs" table: `src/i18n/request.ts` runs on the server, when a page renders or prerenders, and gives next-intl the locale and the messages.
  - Add rows to the folder map for `messages/` (the texts the screens show, one namespace per feature) and `src/i18n/` (next-intl's setup). The `src/lib/` row stops naming `messages/`.
  - Logging in (line 140): "The text of each message is in [`messages/en.json`](../../messages/en.json), under `Login`."
  - Adding a new area (line 187): "Text in its own namespace in `messages/en.json`".
- [ ] **Step 3: `design-guide.md` line 193:** "Take its message from `messages/en.json`, never from a library's own error text."
- [ ] **Step 4: Check.** `grep -rn "lib/messages" AGENTS.md README.md docs --include=*.md | grep -v docs/explanation/decisions/00` finds nothing. Run `npm run format:check`.
- [ ] **Step 5: Commit.** Stage the three files, then commit `docs: add the messages rule and update the architecture docs`.

---

### Task 6: ADR 0022

**Files:**
- Create: `docs/explanation/decisions/0022-keep-screen-texts-in-next-intl-messages.md`, from `templates/adr.md`
- Modify: `docs/explanation/decisions/README.md`

- [ ] **Step 1: Write the ADR.** Frontmatter: `status: accepted`, `date:` the day of writing, `decision-makers: repository owner`. Content:
  - Context: the texts are spread out and a second language is undecided.
  - Considered options: the design's five approaches.
  - Outcome: next-intl without i18n routing.
  - Consequences: all messages go to the browser (about 1 KB today), tests need the provider and the `next-intl/server` mock, `@swc/core` and `@parcel/watcher` are denied in `allowScripts`, and a second language means a second file plus a decision on how to pick it.
  - Confirmation: the AGENTS.md rule, the typecheck on keys and codes, and `messages/__tests__/en.test.ts`.
  - More information: issue #64, #75 and next-intl's docs.
- [ ] **Step 2: Index.** Under "Stack and architecture", after 0020, add `| [0022](0022-keep-screen-texts-in-next-intl-messages.md) | Keep screen texts in next-intl messages, in one English file |`.
- [ ] **Step 3: Commit.** Stage both files, then commit `docs: add ADR 0022 on keeping screen texts in next-intl messages`.

---

### Task 7: Review, push and the PR

- [ ] **Step 1: Code review.** Run superpowers:requesting-code-review on the whole branch against `design.md` and this plan. Fix every finding it confirms, minor ones too, with one commit per logical fix, staged by path.
- [ ] **Step 2: Verify.** The five checks pass, `npx playwright test --list` works, and `git status` is clean.
- [ ] **Step 3: Ask the owner once,** showing:
  - every "Done when" line of #64, before and after ticking. All seven get ticked except the fifth ("The screens look and read as before: the end-to-end tests pass…"), which stays unticked until CI's end-to-end tests are green, because CI runs only on pull requests.
  - the PR title (`refactor: move screen texts into next-intl messages`) and its body, from the PR template: the Summary with `Closes #64`, the Changes, How to test (Task 4's results, the preview at 390 and 1280 px), and the checklist with the owner's checkbox unticked. The body ends with "🤖 Generated with [Claude Code](https://claude.com/claude-code)".

  The OK covers: `git push`; `gh issue edit 64` for the six lines; `gh pr create --base main --assignee spanciuc`; pushing fixes for CI failures; and, after green, `gh issue edit 64` to tick the fifth line (shown again first).
- [ ] **Step 4: Run it.** Push, tick the six lines and check the live issue body. Open the PR. Watch CI with `gh run watch`. Fix a failure at its cause, without re-running a flaky test until it passes. Once CI is green, show the fifth line before and after, tick it, and check the live body.
- [ ] **Step 5: Hand over.** Give the owner the PR link and the Vercel preview link to check at 390 and 1280 px. The owner ticks the review checkbox.
