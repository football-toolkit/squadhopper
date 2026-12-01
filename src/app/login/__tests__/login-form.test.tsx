import { beforeEach, expect, test, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("../actions", () => ({ logIn: vi.fn() }));
vi.mock("@/components/error-toaster", () => ({
  showError: vi.fn(),
  closeError: vi.fn(),
}));
vi.mock("@/lib/navigation", () => ({ goTo: vi.fn(), reloadPage: vi.fn() }));

import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { LoginForm } from "../login-form";
import { logIn } from "../actions";
import { closeError, showError } from "@/components/error-toaster";
import { goTo, reloadPage } from "@/lib/navigation";
import messages from "../../../../messages/en.json";
import { renderWithMessages } from "@/i18n/__tests__/render-with-messages";

const email = () =>
  screen.getByLabelText(messages.Login.emailLabel) as HTMLInputElement;
const password = () =>
  screen.getByLabelText(messages.Login.passwordLabel) as HTMLInputElement;
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
const click = (el: HTMLElement) => fireEvent.click(el);
const button = () => screen.getByRole("button", { name: messages.Login.logIn });

beforeEach(() => {
  vi.mocked(logIn).mockReset();
  vi.mocked(showError).mockReset().mockReturnValue("t1");
  vi.mocked(closeError).mockReset();
  vi.mocked(goTo).mockReset();
  vi.mocked(reloadPage).mockReset();
});

test("the form is built for browsers and password managers", () => {
  const { container } = renderWithMessages(<LoginForm />);
  expect(container.querySelector("form")?.noValidate).toBe(true);
  expect(email().type).toBe("email");
  expect(email().autocomplete).toBe("email");
  expect(password().type).toBe("password");
  expect(password().autocomplete).toBe("current-password");
  expect(button().textContent).toContain(messages.Login.logIn);
  expect(screen.getByTestId("log-in-icon")).toBeDefined();
});

test("both empty: shows both messages, marks the fields and focuses Email", async () => {
  renderWithMessages(<LoginForm />);
  click(button());
  const emailMsg = screen.getByText(messages.Login.emailMissing);
  const passwordMsg = screen.getByText(messages.Login.passwordMissing);
  expect(email().getAttribute("aria-invalid")).toBe("true");
  expect(password().getAttribute("aria-invalid")).toBe("true");
  expect(email().getAttribute("aria-describedby")).toBe(emailMsg.id);
  expect(password().getAttribute("aria-describedby")).toBe(passwordMsg.id);
  expect(logIn).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(email());
});

test("a field error has a decorative icon and small-print text", () => {
  renderWithMessages(<LoginForm />);
  click(button());
  const msg = screen.getByText(messages.Login.emailMissing);
  expect(msg.classList.contains("text-xs")).toBe(true);
  expect(msg.classList.contains("text-destructive")).toBe(true);
  const icon = msg.querySelector('[data-testid="field-error-icon"]');
  expect(icon).not.toBeNull();
  expect(icon?.getAttribute("aria-hidden")).toBe("true");
  expect(screen.getAllByTestId("field-error-icon")).toHaveLength(2);
});

test("an invalid field shows a full-strength 1 px border and no ring", () => {
  renderWithMessages(<LoginForm />);
  click(button());
  const classes = Array.from(email().classList);
  expect(classes).toContain("aria-invalid:ring-0");
  expect(classes).toContain("dark:aria-invalid:border-destructive");
  expect(classes).not.toContain("dark:aria-invalid:border-destructive/50");
  expect(classes).not.toContain("aria-invalid:ring-3");
  // Keyboard focus keeps the normal light ring, never the red one.
  expect(classes).toContain("aria-invalid:focus-visible:ring-3");
  expect(classes).toContain("aria-invalid:focus-visible:ring-ring/50");
  expect(classes).toContain("dark:aria-invalid:focus-visible:ring-ring/50");
});

test("an email without a domain shows only the invalid-email message", async () => {
  renderWithMessages(<LoginForm />);
  type(email(), "ana.example");
  type(password(), "secret");
  click(button());
  expect(screen.getByText(messages.Login.emailInvalid)).toBeDefined();
  expect(screen.queryByText(messages.Login.passwordMissing)).toBeNull();
});

test("typing in a field clears only its message", async () => {
  renderWithMessages(<LoginForm />);
  click(button());
  type(email(), "a");
  expect(screen.queryByText(messages.Login.emailMissing)).toBeNull();
  expect(email().getAttribute("aria-invalid")).toBeNull();
  expect(screen.getByText(messages.Login.passwordMissing)).toBeDefined();
  expect(password().getAttribute("aria-invalid")).toBe("true");
});

test("while pending the controls are disabled and a second click does nothing", async () => {
  // Resolved at the end: React chains async transitions, so a promise that
  // never settles would block the next test's transition.
  let settle: (result: { ok: false; code: "unavailable" }) => void = () => {};
  vi.mocked(logIn).mockReturnValue(
    new Promise((resolve) => {
      settle = resolve;
    }),
  );
  renderWithMessages(<LoginForm />);
  type(email(), "ana@example.com");
  type(password(), "secret");
  click(button());
  const pending = screen.getByRole("button", {
    name: messages.Login.loggingIn,
  });
  expect((pending as HTMLButtonElement).disabled).toBe(true);
  expect(email().disabled).toBe(true);
  expect(password().disabled).toBe(true);
  const spinner = screen.getByRole("status", { hidden: true });
  expect(spinner.getAttribute("class")).toContain("motion-reduce:animate-none");
  click(pending);
  expect(logIn).toHaveBeenCalledTimes(1);
  settle({ ok: false, code: "unavailable" });
  await waitFor(() => expect(button().hasAttribute("disabled")).toBe(false));
});

test("success goes to the home page, replacing the history entry", async () => {
  vi.mocked(logIn).mockResolvedValue({ ok: true });
  renderWithMessages(<LoginForm />);
  type(email(), "ana@example.com");
  type(password(), "secret");
  click(button());
  await waitFor(() =>
    expect(goTo).toHaveBeenCalledWith("/", { replace: true }),
  );
});

test("wrong credentials: popup, email kept, password cleared, controls enabled", async () => {
  vi.mocked(logIn).mockResolvedValue({
    ok: false,
    code: "invalid_credentials",
  });
  renderWithMessages(<LoginForm />);
  type(email(), "ana@example.com");
  type(password(), "secret");
  click(button());
  await waitFor(() =>
    expect(showError).toHaveBeenCalledWith(
      messages.Login.errors.invalid_credentials,
    ),
  );
  expect(email().value).toBe("ana@example.com");
  expect(password().value).toBe("");
  await waitFor(() => expect(button().hasAttribute("disabled")).toBe(false));
  expect(email().disabled).toBe(false);
  expect(password().disabled).toBe(false);
});

test("every click closes the last popup, even when the field check stops it", async () => {
  vi.mocked(logIn).mockResolvedValue({
    ok: false,
    code: "invalid_credentials",
  });
  renderWithMessages(<LoginForm />);
  type(email(), "ana@example.com");
  type(password(), "secret");
  click(button());
  await waitFor(() => expect(showError).toHaveBeenCalled());
  await waitFor(() => expect(button().hasAttribute("disabled")).toBe(false));
  click(button());
  expect(closeError).toHaveBeenCalledWith("t1");
  expect(screen.getByText(messages.Login.passwordMissing)).toBeDefined();
});

test("unavailable keeps both values", async () => {
  vi.mocked(logIn).mockResolvedValue({ ok: false, code: "unavailable" });
  renderWithMessages(<LoginForm />);
  type(email(), "ana@example.com");
  type(password(), "secret");
  click(button());
  await waitFor(() =>
    expect(showError).toHaveBeenCalledWith(messages.Login.errors.unavailable),
  );
  expect(email().value).toBe("ana@example.com");
  expect(password().value).toBe("secret");
});

test("a thrown action is treated as unavailable", async () => {
  vi.mocked(logIn).mockRejectedValue(new Error("network"));
  renderWithMessages(<LoginForm />);
  type(email(), "ana@example.com");
  type(password(), "secret");
  click(button());
  await waitFor(() =>
    expect(showError).toHaveBeenCalledWith(messages.Login.errors.unavailable),
  );
  expect(password().value).toBe("secret");
});

test("a login page from an older build reloads instead of showing a popup", async () => {
  vi.mocked(logIn).mockRejectedValue(new UnrecognizedActionError("old build"));
  renderWithMessages(<LoginForm />);
  type(email(), "ana@example.com");
  type(password(), "secret");
  click(button());
  await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1));
  expect(showError).not.toHaveBeenCalled();
});

test("Enter in the password field submits once", async () => {
  vi.mocked(logIn).mockResolvedValue({ ok: true });
  renderWithMessages(<LoginForm />);
  type(email(), "ana@example.com");
  type(password(), "secret");
  fireEvent.submit(password().form!);
  await waitFor(() => expect(logIn).toHaveBeenCalledTimes(1));
});

test("spaces in the password reach the action unchanged", async () => {
  vi.mocked(logIn).mockResolvedValue({ ok: true });
  renderWithMessages(<LoginForm />);
  type(email(), " ana@example.com ");
  type(password(), "  pass word  ");
  click(button());
  await waitFor(() =>
    expect(logIn).toHaveBeenCalledWith({
      email: "ana@example.com",
      password: "  pass word  ",
    }),
  );
});
