// A test helper, not a test: Vitest runs only files named *.test.*.
import { render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import messages from "../../../messages/en.json";

type Namespace = keyof typeof messages;

/** Renders `ui` with the app's messages, as the root layout does. */
export function renderWithMessages(ui: ReactElement): RenderResult {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

/** Formats a message, for texts with arguments such as `{appName}`. */
export const t = createTranslator({ locale: "en", messages });

/**
 * Stands in for next-intl/server, whose functions throw outside React Server
 * Components. Use it as:
 * vi.mock("next-intl/server", async () =>
 *   (await import("@/i18n/__tests__/render-with-messages")).nextIntlServerMock);
 */
export const nextIntlServerMock = {
  getTranslations: async <N extends Namespace>(namespace: N) =>
    createTranslator({ locale: "en", messages, namespace }),
};
