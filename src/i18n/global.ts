import type messages from "../../messages/en.json";

// Types next-intl's keys from the messages file, so an unknown key, or an
// error code with no message, fails `npm run typecheck`.
declare module "next-intl" {
  interface AppConfig {
    Locale: "en";
    Messages: typeof messages;
  }
}
