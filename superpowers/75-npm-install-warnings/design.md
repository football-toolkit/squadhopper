# Clear the npm install warnings we own: design

Issue: #75. Branch: `75-npm-install-warnings`.

## Problem

`npm ci` and every Vercel build log show two warnings that the project owns:

- `install scripts not yet covered by allowScripts: unrs-resolver@1.12.2 (postinstall: node postinstall.js)`. `unrs-resolver` comes in through `eslint-config-next` (`eslint-import-resolver-typescript`). npm only warns today, but a later release is planned to block scripts that `allowScripts` doesn't cover.
- `deprecated tsconfck@3.1.6: unmaintained`. Its only dependent is `vite-tsconfig-paths` 6.1.1, which `vitest.config.mts` uses so the tests resolve the `@/…` imports.

## Checked against the docs and the installed packages

- npm 11.21.3, `npm help install-scripts`: `deny` records "an explicit denial for the named packages (a name-only `false` entry)". A name-only entry covers every version, so Dependabot bumps don't bring the warning back. An `approve` entry is pinned to the installed version by default.
- `unrs-resolver/postinstall.js` only calls `napi-postinstall`'s `checkAndPreparePackage`. It looks for the native binding for this platform and downloads it from the registry only when npm didn't install it.
- `package-lock.json` lists all 22 `@unrs/resolver-binding-*` packages, `linux-x64-gnu` (Vercel and CI) included, and `npm ci` installs the right one as an optional dependency. The script has nothing to do.
- `npm ls tsconfck`: `vite-tsconfig-paths` is its only dependent.
- Vite 8.3.5 (`node_modules/vite/dist/node/index.d.ts`): `ResolveOptions.tsconfigPaths?: boolean`, "Enable tsconfig paths resolution", default `false`. See also https://vite.dev/config/shared-options. Vitest 5.1.2 runs on that Vite.

The issue is accurate. The owner settled the choices on Dec 10: deny the script, not approve it, and replace the plugin with the built-in option.

## Decision

1. **Deny `unrs-resolver`'s install script** with `npm install-scripts deny unrs-resolver`, which adds `"unrs-resolver": false` to `allowScripts` in `package.json`. This follows the existing `@swc/core` and `@parcel/watcher` entries (ADR 0022). Deny, not approve: the script would only download a binding the lockfile already installs, and running no script is the safer default. The entry is name-only, so it covers future versions.
2. **Remove `vite-tsconfig-paths`** with `npm uninstall vite-tsconfig-paths`, which also takes `tsconfck` out of the lockfile. In `vitest.config.mts`, drop the import and `tsconfigPaths()`, and set `resolve.tsconfigPaths: true`.

No ADR: denying an install script repeats the choice ADR 0022 already records, and the Vite option replaces the plugin like for like.

## Out of scope

- The three `ERESOLVE overriding peer dependency` warnings: `eslint-plugin-import`, `eslint-plugin-jsx-a11y` and `eslint-plugin-react` in `eslint-config-next` declare ESLint up to 9. They go away when those plugins update. No npm `overrides` for ESLint.
- `Unknown env config "cache-dir"`: Vercel's build machine sets it.

## Tests

- No new test. The existing unit tests import with `@/…`, so they fail to resolve if the built-in option doesn't work. To prove it, run `npm test` once with `tsconfigPaths: true` taken out and see the imports fail, then put it back.
- `npm ci` prints no `install-scripts` warning, and no `tsconfck` deprecation.
- `node -e "require('unrs-resolver')"` loads the installed binding without the script. `npm run lint` is no proof here: the only `import/*` rule turned on, `import/no-anonymous-default-export`, never resolves imports, so lint doesn't load `unrs-resolver`.
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check` and `npm run build` pass. After the PR opens, the Vercel preview build log shows no `allowScripts` warning.
