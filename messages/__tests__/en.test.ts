import { createTranslator } from "next-intl";
import { expect, test } from "vitest";
import messages from "../en.json";
import { APP_NAME } from "@/lib/app-name";

// Formatted through next-intl, so the tests also catch ICU syntax that would
// change the text, such as an apostrophe that starts quoted text.
const t = createTranslator({ locale: "en", messages });

test("the login error messages are the agreed texts", () => {
  expect(t("Login.errors.invalid_credentials")).toBe(
    "Wrong email or password.",
  );
  expect(t("Login.errors.unavailable")).toBe(
    "Can't log in right now. Try again in a few minutes.",
  );
});

test("the field messages are the agreed texts", () => {
  expect(t("Login.emailMissing")).toBe("Enter your email");
  expect(t("Login.emailInvalid")).toBe("Enter a valid email address");
  expect(t("Login.passwordMissing")).toBe("Enter your password");
});

test("the logout error message is the agreed text", () => {
  expect(t("Logout.logOutFailed")).toBe("Can't log out right now. Try again.");
});

test("apostrophes print as written", () => {
  expect(t("NotFound.lead")).toBe("This page doesn't exist or has moved.");
});

test("the home link is named after the app", () => {
  expect(t("Common.homeLink", { appName: APP_NAME })).toBe(`${APP_NAME} home`);
});
