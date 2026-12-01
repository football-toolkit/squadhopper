import type { Page } from "@playwright/test";
import { TEST_USER } from "../../src/lib/auth/test-user";
import messages from "../../messages/en.json";

/** Logs in as the test user through the login screen and waits for home. */
export async function logIn(page: Page): Promise<void> {
  await page.goto("/login");
  await page
    .getByLabel(messages.Login.emailLabel, { exact: true })
    .fill(TEST_USER.email);
  await page
    .getByLabel(messages.Login.passwordLabel, { exact: true })
    .fill(TEST_USER.password);
  await page.getByRole("button", { name: messages.Login.logIn }).click();
  // Wait for home's load event, not just the URL: its scripts run before load,
  // so a click right after this (such as on Log out) reaches React.
  await page.waitForURL("/");
}
