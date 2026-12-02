import { expect, test, type Page, type Route } from "@playwright/test";
import { TEST_USER, UNAVAILABLE_EMAIL } from "../src/lib/auth/test-user";
import messages from "../messages/en.json";
import { logIn } from "./helpers/log-in";

// Buttons that can be clicked show the hand cursor; disabled and busy ones
// don't (see the design guide's "Button cursor"). Touch screens have no
// cursor, so these only matter on desktop.

// Each test logs in fresh, so a held request never touches the shared session.
test.use({ storageState: { cookies: [], origins: [] } });

// Holds the next POST to the path, so its button stays busy. `held` resolves
// once the request arrives; abort it afterwards, so it never reaches the app.
async function holdPost(
  page: Page,
  path: string,
): Promise<{ held: Promise<Route> }> {
  let resolveHeld!: (route: Route) => void;
  const held = new Promise<Route>((resolve) => (resolveHeld = resolve));
  await page.route(path, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    resolveHeld(route);
  });
  return { held };
}

async function fillLogin(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel(messages.Login.emailLabel, { exact: true }).fill(email);
  await page
    .getByLabel(messages.Login.passwordLabel, { exact: true })
    .fill(TEST_USER.password);
}

test("Log in shows the hand, and doesn't while logging in", async ({
  page,
}) => {
  await fillLogin(page, TEST_USER.email);
  const logInButton = page.getByRole("button", { name: messages.Login.logIn });
  await expect(logInButton).toHaveCSS("cursor", "pointer");

  const { held: heldLogin } = await holdPost(page, "**/login");
  await logInButton.click();
  const busy = page.getByRole("button", { name: messages.Login.loggingIn });
  await expect(busy).toBeDisabled();
  await expect(busy).not.toHaveCSS("cursor", "pointer");
  await (await heldLogin).abort();
});

test("Log out shows the hand, and doesn't while logging out", async ({
  page,
}) => {
  await logIn(page);
  const logOutButton = page.getByRole("button", {
    name: messages.Logout.logOut,
  });
  await expect(logOutButton).toHaveCSS("cursor", "pointer");

  const { held: heldLogout } = await holdPost(page, "**/logout");
  await logOutButton.click();
  const busy = page.getByRole("button", { name: messages.Logout.loggingOut });
  await expect(busy).toBeDisabled();
  await expect(busy).not.toHaveCSS("cursor", "pointer");
  await (await heldLogout).abort();
});

test("the error popup's close button shows the hand", async ({ page }) => {
  await fillLogin(page, UNAVAILABLE_EMAIL);
  await page.getByRole("button", { name: messages.Login.logIn }).click();
  const close = page.getByRole("button", {
    name: messages.Common.close,
    includeHidden: true,
  });
  await expect(close).toHaveCSS("cursor", "pointer");
});

// No screen uses these yet, but Base UI marks a button disabled this way when
// it has focusableWhenDisabled or isn't a native <button>.
test("buttons marked aria-disabled don't show the hand", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<button aria-disabled="true">Marked disabled</button>
       <div role="button" aria-disabled="true">Div marked disabled</div>
       <button aria-disabled="false">Marked enabled</button>
       <div role="button">Div button</div>`,
    );
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });

  await expect(button("Marked disabled")).not.toHaveCSS("cursor", "pointer");
  await expect(button("Div marked disabled")).not.toHaveCSS(
    "cursor",
    "pointer",
  );
  await expect(button("Marked enabled")).toHaveCSS("cursor", "pointer");
  await expect(button("Div button")).toHaveCSS("cursor", "pointer");
});
