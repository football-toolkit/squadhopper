import { expect, test, vi } from "vitest";

// Outside React Server Components, next-intl's getRequestConfig throws, so
// it returns the config function unchanged here.
vi.mock("next-intl/server", () => ({
  getRequestConfig: (fn: unknown) => fn,
}));

import getConfig from "../request";
import messages from "../../../messages/en.json";

// In the app, reading requestLocale reads the request's headers, which would
// render every page on each request instead of prerendering it.
const paramsThatThrowWhenRead = {
  locale: undefined,
  get requestLocale(): never {
    throw new Error("the request config read the request");
  },
};

test("the request config is always English with every message, and reads nothing from the request", async () => {
  await expect(getConfig(paramsThatThrowWhenRead as never)).resolves.toEqual({
    locale: "en",
    messages,
  });
});
