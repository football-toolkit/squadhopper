import { expect, test, vi } from "vitest";
import { screen } from "@testing-library/react";

vi.mock(
  "next-intl/server",
  async () =>
    (await import("@/i18n/__tests__/render-with-messages")).nextIntlServerMock,
);

import NotFound, { generateMetadata } from "../not-found";
import { renderWithMessages } from "@/i18n/__tests__/render-with-messages";
import { APP_NAME } from "@/lib/app-name";
import messages from "../../../messages/en.json";

test("the 404 page has the heading, with 404 in volt", () => {
  renderWithMessages(<NotFound />);
  expect(
    screen.getByRole("heading", { level: 1, name: "404 Page not found." }),
  ).toBeDefined();
  expect(screen.getByText("404").className).toContain("text-primary");
});

test("the 404 page shows the lead text", () => {
  renderWithMessages(<NotFound />);
  expect(screen.getByText(messages.NotFound.lead)).toBeDefined();
});

test("Back to home is one link to /, styled as the main button", () => {
  renderWithMessages(<NotFound />);
  const links = screen.getAllByRole("link", {
    name: messages.NotFound.backHome,
  });
  expect(links).toHaveLength(1);
  expect(links[0].getAttribute("href")).toBe("/");
  expect(links[0].className).toContain("bg-primary");
  expect(links[0].className).toContain("text-primary-foreground");
  expect(links[0].className).toContain("h-12");
  expect(links[0].className).toContain("text-xl");
  expect(links[0].className).not.toMatch(/(^|\s)(h-8|text-sm)(\s|$)/);
  expect(links[0].className).not.toMatch(/(ring|outline)-primary/);
  const buttons = screen.getAllByRole("button");
  expect(buttons).toHaveLength(1);
  expect(buttons[0].textContent).toBe(messages.Logout.logOut);
});

test("the header shows the app name and a Log out button", () => {
  renderWithMessages(<NotFound />);
  expect(screen.getByRole("banner").textContent).toContain(APP_NAME);
  expect(
    screen.getByRole("button", { name: messages.Logout.logOut }),
  ).toBeDefined();
});

test("the 404 page has its own title, built from the app name", async () => {
  expect((await generateMetadata()).title).toBe(`Page not found · ${APP_NAME}`);
});
