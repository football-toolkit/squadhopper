import { expect, test } from "@playwright/test";
import { createTranslator } from "next-intl";
import messages from "../messages/en.json";
import { APP_NAME } from "../src/lib/app-name";

const t = createTranslator({ locale: "en", messages });

for (const path of ["/does-not-exist", "/a/b/c"]) {
  test(`${path} answers 404 and shows the 404 page`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(t("NotFound.title", { appName: APP_NAME }));
    await expect(
      page.getByRole("heading", { level: 1, name: /page not found/i }),
    ).toBeVisible();
  });
}

test('"Back to home" opens the home page', async ({ page }) => {
  await page.goto("/does-not-exist");
  await page.getByRole("link", { name: messages.NotFound.backHome }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("heading", { level: 1, name: /all your matches/i }),
  ).toBeVisible();
});
