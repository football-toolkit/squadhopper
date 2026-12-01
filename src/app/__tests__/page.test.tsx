import { expect, test } from "vitest";
import { screen } from "@testing-library/react";
import Page from "../page";
import { renderWithMessages } from "@/i18n/__tests__/render-with-messages";
import { APP_NAME } from "@/lib/app-name";
import messages from "../../../messages/en.json";

test("the home page has the heading, with one place. in volt", () => {
  renderWithMessages(<Page />);
  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "All your matches in one place.",
    }),
  ).toBeDefined();
  expect(screen.getByText("one place.").className).toContain("text-primary");
});

test("the home page shows the lead text", () => {
  renderWithMessages(<Page />);
  expect(screen.getByText(messages.Home.lead)).toBeDefined();
});

test("the header shows the app name and a Log out button", () => {
  renderWithMessages(<Page />);
  expect(screen.getByRole("banner").textContent).toContain(APP_NAME);
  expect(
    screen.getByRole("button", { name: messages.Logout.logOut }),
  ).toBeDefined();
});

test("Coming soon is gone, and the only link goes home", () => {
  renderWithMessages(<Page />);
  expect(screen.queryByText("Coming soon")).toBeNull();
  const links = screen.getAllByRole("link");
  expect(links).toHaveLength(1);
  expect(links[0].getAttribute("href")).toBe("/");
});
