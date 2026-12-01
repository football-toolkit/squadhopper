import { expect, test, vi } from "vitest";

// Outside React Server Components, next-intl's getRequestConfig throws, so
// it returns the config function unchanged here.
vi.mock("next-intl/server", () => ({
  getRequestConfig: (fn: unknown) => fn,
}));

import getConfig from "../request";
import messages from "../../../messages/en.json";

test("the request config is always English with every message", async () => {
  await expect(getConfig({} as never)).resolves.toEqual({
    locale: "en",
    messages,
  });
});
