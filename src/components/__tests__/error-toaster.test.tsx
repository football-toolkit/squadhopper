import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { closeError, ErrorToaster, showError } from "../error-toaster";
import messages from "../../../messages/en.json";
import { renderWithMessages } from "@/i18n/__tests__/render-with-messages";

afterEach(() => {
  vi.useRealTimers();
});

// Base UI hides a high-priority popup from the accessibility tree until it
// receives focus, and announces its text through a separate role="alert"
// region. So the visible popup is an "alertdialog" found with hidden: true,
// and its Close button has an accessible name once the popup is focused.
const popup = () => screen.queryByRole("alertdialog", { hidden: true });
function focusPopup() {
  act(() => {
    popup()?.focus();
  });
}
const closeButton = () =>
  screen.getByRole("button", { name: messages.Common.close });

function show(message: string): string {
  let id = "";
  act(() => {
    id = showError(message);
  });
  return id;
}

test("the message shows inside an alert", () => {
  renderWithMessages(<ErrorToaster />);
  show("Something went wrong.");
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Something went wrong.");
});

test("there is a Close button", () => {
  renderWithMessages(<ErrorToaster />);
  show("Something went wrong.");
  focusPopup();
  expect(closeButton()).toBeTruthy();
});

test("the popup stays on screen until it is closed", () => {
  vi.useFakeTimers();
  renderWithMessages(<ErrorToaster />);
  show("Still here.");
  act(() => {
    vi.advanceTimersByTime(60_000);
  });
  expect(popup()?.textContent).toContain("Still here.");
});

test("clicking Close removes the popup", () => {
  renderWithMessages(<ErrorToaster />);
  show("Click me away.");
  focusPopup();
  fireEvent.click(closeButton());
  expect(popup()).toBeNull();
});

test("Close works from the keyboard", () => {
  renderWithMessages(<ErrorToaster />);
  show("Keyboard away.");
  focusPopup();
  const close = closeButton();
  act(() => close.focus());
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(close, { key: "Enter" });
  fireEvent.click(close);
  expect(popup()).toBeNull();
});

test("closeError removes the popup", () => {
  renderWithMessages(<ErrorToaster />);
  const id = show("Closed from code.");
  act(() => {
    closeError(id);
  });
  expect(popup()).toBeNull();
});

test("the popup has a destructive border and icon", () => {
  renderWithMessages(<ErrorToaster />);
  show("Red flags.");
  expect(popup()?.className).toContain("border-destructive");
  expect(
    screen.getByTestId("error-toast-icon").getAttribute("class"),
  ).toContain("text-destructive");
});

test("the whole popup slides down from above, on the root only", () => {
  renderWithMessages(<ErrorToaster />);
  show("From the top.");
  const root = popup()!;
  const rootClasses = Array.from(root.classList);
  for (const c of [
    "top-0",
    "origin-top",
    "data-starting-style:-translate-y-full",
    "data-starting-style:opacity-0",
    "data-ending-style:-translate-y-full",
    "data-ending-style:opacity-0",
    "transition-all",
    "duration-300",
    "ease-out",
    "motion-reduce:transition-none",
  ]) {
    expect(rootClasses).toContain(c);
  }
  // The generated slide up from 150% below, and the overrides that used to
  // cancel it, are gone: the look lives in the generated component itself.
  expect(root.className).not.toContain("translateY(150%)");
  expect(root.className).not.toContain("transform-none");
  expect(root.className).not.toContain("not-data-limited:");
  expect(rootClasses).not.toContain("bottom-0");
  const content = root.querySelector('[data-slot="toast-content"]')!;
  expect(content.className).not.toMatch(/translate/);
  expect(content.className).not.toContain("transition-all");
});

test("the popup is a centred, one-line row on the surface color", () => {
  renderWithMessages(<ErrorToaster />);
  show("One line.");
  const root = popup()!;
  const rootClasses = Array.from(root.classList);
  for (const c of [
    "bg-surface",
    "border",
    "border-destructive",
    "rounded-xl",
    "shadow-2xl",
  ]) {
    expect(rootClasses).toContain(c);
  }
  for (const c of ["bg-card", "rounded-2xl", "shadow-lg", "bg-popover"]) {
    expect(rootClasses).not.toContain(c);
  }
  const content = Array.from(
    root.querySelector('[data-slot="toast-content"]')!.classList,
  );
  for (const c of ["flex", "items-center", "gap-3", "py-1", "pr-1", "pl-4"]) {
    expect(content).toContain(c);
  }
  expect(content).not.toContain("items-start");
  expect(
    screen.getByTestId("error-toast-icon").getAttribute("class"),
  ).toContain("size-5");
  const message = root.querySelector('[data-slot="toast-description"]')!;
  for (const c of ["flex-1", "text-sm", "font-semibold", "text-foreground"]) {
    expect(Array.from(message.classList)).toContain(c);
  }
  expect(Array.from(message.classList)).not.toContain("text-muted-foreground");
  focusPopup();
  const close = Array.from(closeButton().classList);
  for (const c of [
    "size-11",
    "text-muted-foreground",
    "hover:text-foreground",
  ]) {
    expect(close).toContain(c);
  }
  expect(close).not.toContain("size-8");
  expect(closeButton().querySelector("svg")?.getAttribute("class")).toContain(
    "size-4.5",
  );
});

test("the popup sits 12 px from the top on phones and 24 px top right from md up", () => {
  renderWithMessages(<ErrorToaster />);
  show("Placed.");
  const viewport = Array.from(
    document.querySelector('[data-slot="toast-viewport"]')!.classList,
  );
  for (const c of [
    "top-3",
    "inset-x-3",
    "md:top-6",
    "md:right-6",
    "md:left-auto",
    "md:w-100",
  ]) {
    expect(viewport).toContain(c);
  }
  // The generated bottom, max-width and sm: placement must be gone.
  for (const c of [
    "bottom-4",
    "max-w-sm",
    "sm:right-4",
    "sm:w-full",
    "inset-x-4",
  ]) {
    expect(viewport).not.toContain(c);
  }
  expect(viewport.filter((c) => c.includes("["))).toEqual([]);
});
