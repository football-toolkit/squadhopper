import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { expect, test, vi } from "vitest";
import RootLayout, { metadata, viewport } from "../layout";
import { BfcacheReload } from "@/components/bfcache-reload";
import { ErrorToaster } from "@/components/error-toaster";
import { APP_NAME } from "@/lib/app-name";

// next/font only works inside the Next.js build, so each font returns a fixed class.
vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "inter-variable" }),
  Barlow_Condensed: () => ({ variable: "barlow-variable" }),
}));

test("the page title is the app name", () => {
  expect(metadata.title).toBe(APP_NAME);
});

test("phone browsers color their bar with the surface color", () => {
  expect(viewport.themeColor).toBe("#141A22");
});

test("the root element is dark and carries both font variables", () => {
  const html = RootLayout({ children: null } as LayoutProps<"/">);
  const classes = html.props.className.split(" ");
  for (const c of [
    "dark",
    "scheme-dark",
    "inter-variable",
    "barlow-variable",
  ]) {
    expect(classes).toContain(c);
  }
});

type JsxElement = ReactElement<{ children: unknown }>;

test("the body wraps the page, the popups and the bfcache reload in the messages provider", () => {
  const page = <main />;
  const html = RootLayout({ children: page } as LayoutProps<"/">) as JsxElement;
  const body = html.props.children as JsxElement;
  const provider = body.props.children as JsxElement;
  expect(provider.type).toBe(NextIntlClientProvider);
  // With no props, the provider sends every message to Client Components.
  expect(Object.keys(provider.props)).toEqual(["children"]);
  const [first, toaster, reload] = provider.props.children as JsxElement[];
  expect(first).toBe(page);
  expect(toaster.type).toBe(ErrorToaster);
  expect(reload.type).toBe(BfcacheReload);
});
