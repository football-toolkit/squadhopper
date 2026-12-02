import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";
import { LogoutButton } from "@/components/logout-button";
import { PitchLayout } from "@/components/pitch-layout";
import { Card } from "@/components/ui/card";

// The tags in the heading message: a line break, and words in volt.
const headingTags = {
  br: () => <br />,
  highlight: (chunks: ReactNode) => (
    <span className="text-primary">{chunks}</span>
  ),
};

export default function Page() {
  const t = useTranslations("Home");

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
      </Card>
    </PitchLayout>
  );
}
