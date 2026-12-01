import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { PitchLayout } from "@/components/pitch-layout";
import { Card } from "@/components/ui/card";
import { Wordmark } from "@/components/wordmark";
import { APP_NAME } from "@/lib/app-name";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Login");
  return { title: t("title", { appName: APP_NAME }) };
}

export default function Page() {
  const t = useTranslations("Login");

  return (
    <PitchLayout>
      <div className="flex w-full flex-col items-center gap-4 md:max-w-md">
        <Card className="w-full gap-4 rounded-2xl border border-border bg-card px-6 pt-8 pb-9 shadow-2xl ring-0 md:px-10 md:pt-10 md:pb-11">
          <div className="flex flex-col items-center gap-2 text-center">
            <Wordmark />
            <p className="text-sm text-muted-foreground">{t("tagline")}</p>
          </div>
          <LoginForm />
        </Card>
        <p className="text-xs text-muted-foreground">{t("signUpsClosed")}</p>
      </div>
    </PitchLayout>
  );
}
