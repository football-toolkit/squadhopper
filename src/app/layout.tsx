import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { BfcacheReload } from "@/components/bfcache-reload";
import { ErrorToaster } from "@/components/error-toaster";
import { APP_NAME } from "@/lib/app-name";
import { cn } from "@/lib/utils";
import "./globals.css";

// "block" waits briefly for the self-hosted font instead of flashing a fallback.
const inter = Inter({
  subsets: ["latin"],
  display: "block",
  variable: "--font-inter",
});

const barlowCondensed = Barlow_Condensed({
  weight: "800",
  style: "italic",
  subsets: ["latin"],
  display: "block",
  variable: "--font-barlow-condensed",
});

export const metadata: Metadata = {
  title: APP_NAME,
};

// A <meta> tag can't read CSS variables, so this repeats --surface (see the design guide).
export const viewport: Viewport = {
  themeColor: "#141A22",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={cn(
        "dark scheme-dark",
        inter.variable,
        barlowCondensed.variable,
      )}
    >
      <body>
        {/* With no props, it takes the locale and every message from
            src/i18n/request.ts and passes them to Client Components. */}
        <NextIntlClientProvider>
          {children}
          <ErrorToaster />
          <BfcacheReload />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
