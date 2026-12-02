import { expect, test } from "@playwright/test";
import { createTranslator } from "next-intl";
import messages from "../messages/en.json";
import { APP_NAME } from "../src/lib/app-name";

const t = createTranslator({ locale: "en", messages });

test("the wordmark opens the home page", async ({ page }) => {
  // Start away from home, so the click really navigates.
  await page.goto("/does-not-exist");
  await page
    .getByRole("link", { name: t("Common.homeLink", { appName: APP_NAME }) })
    .click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("heading", { level: 1, name: /all your matches/i }),
  ).toBeVisible();
});
