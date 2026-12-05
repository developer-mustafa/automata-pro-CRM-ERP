import { AppShellHeader } from "@/components/app-shell-header";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { getCurrentUser } from "@/lib/auth/guards";
import { resolveServerLocale } from "@/lib/i18n/locale-server";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const user = await getCurrentUser();
  const locale = await resolveServerLocale(user?.preferredLocale);
  const params = await searchParams;

  return (
    <div className="min-h-screen bg-slate-50">
      <AppShellHeader user={user} locale={locale} />
      <main className="mx-auto flex max-w-6xl items-center justify-center px-6 py-16">
        <ResetPasswordForm locale={locale} token={params.token ?? ""} />
      </main>
    </div>
  );
}
