# Keep text typed before the login screen loads: design

Issue: #86. Branch: `86-login-early-input-lost`.

## Problem

An email typed in the first moments after the login screen opens is shown but not kept. Pressing Log in shows "Enter your email", the field empties, and no login is sent. It made two WebKit end-to-end tests fail on #82: their snapshots show the Email field empty with "Enter your email", the Password field still filled, and their trace shows no login request.

## Root cause

The Email and Password fields are controlled React inputs: `value` comes from `useState("")` in `src/app/login/login-form.tsx`, and only `onChange` updates it. The login screen is prerendered, so the fields can be typed into before React hydrates the page. React 19.3.1 (`react-dom-client`, `initInput` and `track`):

- While hydrating, it leaves the input's current value alone, so the typed text stays on screen.
- It starts tracking the value from what's already in the field, and fires no `onChange` for it.

So the state stays `""`. On submit the form checks that empty state, and the next render writes `value=""` back into the field. The trace fits: the email was filled 139 ms after `goto` started, before hydration; the password was filled after hydration, so its `onChange` ran.

## Checked against the docs

- React, `<input>` ([source](https://github.com/reactjs/react.dev/blob/main/src/content/reference/react-dom/components/input.md)): "Reading the input values when submitting a form": call `e.preventDefault()` and read the values with `new FormData(e.target)`; uncontrolled inputs take their initial value from `defaultValue`.
- The installed React 19.3.1 source, as above.

The issue is accurate.

## Decision

Make both fields uncontrolled and read them when Log in is pressed.

- `Field` drops `value`. Its `onChange` stays, so typing still clears that field's message.
- `LoginForm` drops the `email` and `password` state. `onSubmit` reads both through the refs it already has (`emailRef.current.value`, `passwordRef.current.value`) and validates them as before.
- The inputs get no `name`. The form has no `action` or `method`, so a submit before the scripts run is the browser's own GET to the same address. With named inputs that GET would put the email and password in the address bar, history and server logs. The final review caught this when the first version read the fields with `FormData`, which needs names. That's why the refs are used, not `FormData` as React's docs suggest.
- After `invalid_credentials`, the password is emptied through its existing ref (`passwordRef.current.value = ""`), as the state did before.

What's on screen is now always what gets checked and sent, however early it was typed, in every browser. Nothing else changes: the same messages, focus moves, popups and disabled state.

Rejected: copying the DOM values into state in an effect after hydration. It patches the symptom and leaves two sources of truth for the same value.

## Tests

- End-to-end, `e2e/login.spec.ts`: "an email typed before the page has loaded is kept". It holds the page's scripts, opens `/login` without waiting for load, types the email and a wrong password, lets the scripts through, and presses Log in. It expects the "Wrong email or password." popup and no "Enter your email". It fails today with "Enter your email" and passes once the form reads the fields. It runs against the mock and Supabase alike.
- End-to-end, `e2e/login.spec.ts`: "Log in before the page has loaded keeps the details out of the address". It blocks the scripts, types both fields and presses Log in, then expects the address not to contain them. It failed with the named inputs (`/login?email=…&password=…`).
- Unit, `src/app/login/__tests__/login-form.test.tsx`: the existing tests keep passing. They type with `fireEvent.change`, which sets the DOM value and fires `onChange`, the same way a person does.
