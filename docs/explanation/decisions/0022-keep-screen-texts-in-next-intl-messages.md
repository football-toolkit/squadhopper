---
status: accepted
date: 2026-12-01
decision-makers: repository owner
---

# 0022: Keep screen texts in next-intl messages, in one English file

## Context and problem statement

The screens' texts sat in two kinds of places. `src/lib/messages/auth.ts` held the login, logout and popup texts, and the home page, the 404 page, the header's link label and two page titles were written into the components. Whether the app needs other languages isn't decided yet. Where should the texts live, so that a second language would be a new file and not a rewrite?

## Decision drivers

- One way to read a text, in Server Components (prerendered pages, `generateMetadata`) and in Client Components (the login form, the logout button, the popup).
- No change for the reader: the same texts, and the pages stay prerendered under Cache Components.
- Typed keys, so a missing text fails the type check.
- Room for plurals and arguments, which match screens will need.
- Small: no locale in the URL and no proxy changes while there is one language.

## Considered options

1. **next-intl without i18n routing**
2. Plain TypeScript modules, as `src/lib/messages/auth.ts` was
3. The Next.js guide's dictionaries (`getDictionary`, with a JSON file per language)
4. i18next
5. next-intl's `useExtracted`

## Decision outcome

Chosen option: **"next-intl without i18n routing"**. Of the stable options, it is the only one with one API for Server and Client Components, ICU messages and typed keys out of the box, and it needs no locale in the URL.

- **The texts** are in `messages/en.json`, one namespace per feature (`Common`, `Home`, `NotFound`, `Login`, `Logout`), with ID keys and ICU syntax. The app name stays in `src/lib/app-name.ts` and goes into messages as `{appName}`.
- **The setup** is the plugin in `next.config.ts`, `src/i18n/request.ts`, which returns the fixed locale `en` and reads nothing from the request, and `NextIntlClientProvider` with no props in the root layout. `src/i18n/global.ts` types the keys through next-intl's `AppConfig`.
- **The pages stay static.** With a fixed locale, the build still lists `/`, `/login` and `/_not-found` as static, and an unknown URL still answers 404.

### Consequences

- Good, because adding a language means adding a second file, plus a decision on how to pick the language. No screen changes.
- Good, because `npm run typecheck` fails on an unknown key, and on an error code with no message.
- Good, because texts with variable parts, plurals included, use ICU syntax instead of string building.
- Bad, because the provider sends every message to the browser (about 1 KB today). If the file grows large, pass a subset to the provider.
- Bad, because tests need setup: components render inside the provider, and `next-intl/server` is mocked in Vitest, where its functions throw (`src/i18n/__tests__/render-with-messages.tsx`).
- Bad, because next-intl adds dependencies, two of them with install scripts (`@swc/core` and `@parcel/watcher`). Both are denied in `allowScripts`, and the app builds without their scripts.
- Bad, because argument types aren't checked: a message missing its `{appName}` argument passes the type check. Checking them needs next-intl's experimental `createMessagesDeclaration`.

### Confirmation

- The `AGENTS.md` rule: every text the screens show goes in `messages/en.json`.
- `npm run typecheck` checks the keys and the login error codes.
- `messages/__tests__/en.test.ts` pins the agreed texts, and the unit and end-to-end tests read texts from `messages/en.json`.

## Pros and cons of the options

### Plain TypeScript modules

- Good, because there is no dependency, and the keys are already typed.
- Bad, because there is no ICU: plurals and arguments would be built by hand.
- Bad, because a second language means writing our own lookup and passing the language around.

### The Next.js guide's dictionaries

- Good, because there is no dependency.
- Bad, because it runs only on the server, so Client Components get their texts through props.
- Bad, because there is no ICU, and its example puts the language in the URL.

### i18next

- Good, because it is widely used, with namespaces in separate files.
- Bad, because it needs more setup for Server Components than next-intl. Its own docs say one file is fine for a small app, so its namespace files bring nothing here.

### next-intl's `useExtracted`

- Good, because the English text stays in the code, and the key is generated.
- Bad, because it is experimental.

## More information

- Issue #64. #75 decides `unrs-resolver`'s install script.
- next-intl: [setup without i18n routing](https://next-intl.dev/docs/getting-started/app-router/without-i18n-routing), [Server & Client Components](https://next-intl.dev/docs/environments/server-client-components), [metadata](https://next-intl.dev/docs/environments/actions-metadata-route-handlers), [TypeScript](https://next-intl.dev/docs/workflows/typescript), [testing](https://next-intl.dev/docs/environments/testing).
- Next.js: [internationalization guide](https://nextjs.org/docs/app/guides/internationalization). i18next: [namespaces](https://www.i18next.com/principles/namespaces).
- Related: [0009](0009-build-with-nextjs.md).
