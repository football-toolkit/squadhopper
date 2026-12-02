import { expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { AppHeader } from "../app-header";
import { renderWithMessages, t } from "@/i18n/__tests__/render-with-messages";
import { APP_NAME } from "@/lib/app-name";

const homeLinkName = t("Common.homeLink", { appName: APP_NAME });

test("the header shows the wordmark and its actions", () => {
  renderWithMessages(
    <AppHeader>
      <button type="button">Act</button>
    </AppHeader>,
  );
  const header = screen.getByRole("banner");
  expect(header.textContent).toContain(APP_NAME);
  expect(within(header).getByRole("button", { name: "Act" })).toBeDefined();
});

test("the wordmark links to the home page, named after the app", () => {
  renderWithMessages(<AppHeader />);
  const links = within(screen.getByRole("banner")).getAllByRole("link");
  expect(links).toHaveLength(1);
  const link = screen.getByRole("link", { name: homeLinkName });
  expect(link.getAttribute("href")).toBe("/");
  expect(link.textContent).toBe(APP_NAME);
});

test("the wordmark link shows a light focus ring, never volt", () => {
  renderWithMessages(<AppHeader />);
  const link = screen.getByRole("link", { name: homeLinkName });
  expect(link.className).toContain("focus-visible:outline-ring");
  expect(link.className).not.toContain("primary");
});
