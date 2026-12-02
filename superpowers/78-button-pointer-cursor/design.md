# Show the hand cursor on buttons: design

Issue: #78. Branch: `78-button-pointer-cursor`.

## Problem

Every button in the app shows the arrow cursor on hover: Log in, Log out and the error popup's close (×). Nothing tells a mouse user they can click.

Root cause, confirmed on the production build in Chromium: the Log in and Log out buttons compute `cursor: default`. Tailwind CSS v4's Preflight no longer gives buttons `cursor: pointer`, so they keep the browser default. The shadcn/ui `Button` (`src/components/ui/button.tsx`) adds no cursor class, and `src/app/globals.css` sets none.

## Checked against the docs

- Tailwind CSS v4 upgrade guide, "Buttons use the default cursor" (read from the docs' source, `tailwindlabs/tailwindcss.com`, `src/docs/upgrade-guide.mdx`): buttons now use `cursor: default`, and the guide gives this base style to bring back the hand:

  ```css
  @layer base {
    button:not(:disabled),
    [role="button"]:not(:disabled) {
      cursor: pointer;
    }
  }
  ```

- Installed Tailwind CSS 4.3.5: `node_modules/tailwindcss/preflight.css` sets no cursor on buttons.
- Installed Base UI 1.9.0 (`useFocusableWhenDisabled`): a disabled native `<button>` gets the `disabled` attribute. With `focusableWhenDisabled`, or when the button isn't a native `<button>` (`nativeButton={false}`, which adds `role="button"`), it gets `aria-disabled="true"` instead, and no `disabled` attribute. Both also get `data-disabled`.

The issue is accurate and up to date. One gap: `:disabled` matches only form controls with the `disabled` attribute, so the guide's rule would give the hand to a button marked only with `aria-disabled="true"`, and to every disabled `role="button"` element, since `:disabled` never matches those.

## Decision

Add the guide's rule once to the `@layer base` block in `src/app/globals.css`, and also skip `aria-disabled="true"`:

```css
button:not(:disabled, [aria-disabled="true"]),
[role="button"]:not(:disabled, [aria-disabled="true"]) {
  cursor: pointer;
}
```

- Base styles, not the `Button` component: every button gets it, including ones shadcn/ui adds later, and the generated `src/components/ui/` files stay untouched.
- `aria-disabled="true"` is excluded, not `data-disabled`: it's the standard attribute, and Base UI sets it in every case where `disabled` is missing.
- In the `base` layer, a `cursor-*` utility on a single element still wins.
- Links styled as buttons (`<Link className={cn(buttonVariants(), …)}>`) are `<a href>` elements, which already show the hand.

## Out of scope

- No edits to `src/components/ui/`.
- No `cursor: not-allowed` on disabled buttons: the issue asks only that they don't show the hand, and the shared `Button` already stops clicks with `disabled:pointer-events-none`.

## Tests

A new end-to-end spec, `e2e/buttons.spec.ts`, on the production build, in Chromium and WebKit. It reads the computed `cursor` with `toHaveCSS`:

- Log in shows `pointer`. While a held login request keeps it on "Logging in…", it doesn't.
- Log out shows `pointer`. While a held logout request keeps it on "Logging out…", it doesn't.
- The error popup's close button shows `pointer`.
- A `<button aria-disabled="true">` and a `<div role="button" aria-disabled="true">`, added to the page, don't show `pointer`, while a plain `<div role="button">` does. This guards the Base UI cases that no screen uses yet.

The pointer checks fail today (`default`). Touch screens have no cursor, so there's no phone check.

## Docs

The design guide gets a "Button cursor" section with the rule and where it lives, and its "Waiting button" list says a waiting button shows no hand.
