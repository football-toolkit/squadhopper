import { expect, test, vi } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("../actions", () => ({ logIn: vi.fn() }));
vi.mock("@/components/error-toaster", () => ({
  showError: vi.fn(),
  closeError: vi.fn(),
}));
vi.mock("@/lib/navigation", () => ({ goTo: vi.fn(), reloadPage: vi.fn() }));
vi.mock(
  "next-intl/server",
  async () =>
    (await import("@/i18n/__tests__/render-with-messages")).nextIntlServerMock,
);

import Page, { generateMetadata } from "../page";
import { APP_NAME } from "@/lib/app-name";
import messages from "../../../../messages/en.json";
import { renderWithMessages } from "@/i18n/__tests__/render-with-messages";

test("shows the wordmark, tagline, sign-ups note, fields and button", () => {
  renderWithMessages(<Page />);
  expect(
    screen.getByText(
      (_, el) => el?.tagName === "P" && el.textContent === APP_NAME,
    ),
  ).toBeDefined();
  expect(screen.getByText(messages.Login.tagline)).toBeDefined();
  expect(screen.getByText(messages.Login.signUpsClosed)).toBeDefined();
  expect(screen.getByLabelText(messages.Login.emailLabel)).toBeDefined();
  expect(screen.getByLabelText(messages.Login.passwordLabel)).toBeDefined();
  expect(
    screen.getByRole("button", { name: messages.Login.logIn }),
  ).toBeDefined();
});

test("has no header and no sign-up or reset links", () => {
  renderWithMessages(<Page />);
  expect(screen.queryByRole("banner")).toBeNull();
  expect(
    screen.queryByRole("link", { name: /sign up|forgot|reset/i }),
  ).toBeNull();
});

test("the title names the screen and the app", async () => {
  expect((await generateMetadata()).title).toBe(`Log in · ${APP_NAME}`);
});
