import { redirect } from "next/navigation";
import { AppShellHeader } from "@/components/app-shell-header";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentUser } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) {
    redirect("/");
  }

  const locale = await resolveServerLocale();
  const params = await searchParams;

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={null} locale={locale} />
      <main className="mx-auto flex max-w-6xl items-center justify-center px-6 py-16">
        <LoginForm locale={locale} callbackUrl={params.callbackUrl ?? "/"} />
      </main>
    </div>
  );
}
