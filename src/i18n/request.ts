import { getRequestConfig } from "next-intl/server";
import messages from "../../messages/en.json";

// The app has one language, so the locale is fixed. Read nothing from the
// request here (no cookies, headers or URL): that would render every page on
// each request instead of prerendering it.
export default getRequestConfig(async () => ({ locale: "en", messages }));
