import type { Metadata } from "next";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";
import { LogoutButton } from "@/components/logout-button";
import { PitchLayout } from "@/components/pitch-layout";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { APP_NAME } from "@/lib/app-name";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("NotFound");
  return { title: t("title", { appName: APP_NAME }) };
}

// The tags in the heading message: a line break, and words in volt.
const headingTags = {
  br: () => <br />,
  highlight: (chunks: ReactNode) => (
    <span className="text-primary">{chunks}</span>
  ),
};

// Keep this synchronous, with no runtime data or Suspense, so an unknown URL
// gets its 404 status before streaming starts.
export default function NotFound() {
  const t = useTranslations("NotFound");

  return (
    <PitchLayout
      header={
        <AppHeader>
          <LogoutButton />
        </AppHeader>
      }
    >
      <Card className="w-full items-center gap-4 rounded-2xl border border-border bg-card px-6 pt-8 pb-9 text-center shadow-2xl ring-0 md:max-w-160 md:px-12 md:pt-10 md:pb-11">
        <h1 className="font-heading text-4xl leading-none font-extrabold italic uppercase md:text-6xl">
          {t.rich("heading", headingTags)}
        </h1>
        <p className="text-sm text-muted-foreground md:text-lg">{t("lead")}</p>
        <Link
          href="/"
          className={cn(
            buttonVariants(),
            "h-12 w-full px-8 font-heading text-xl font-extrabold italic uppercase md:w-auto",
          )}
        >
          {t("backHome")}
        </Link>
      </Card>
    </PitchLayout>
  );
}
