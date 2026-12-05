import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getAuthCopy, type AppLocale } from "@/lib/i18n/dictionary";

export function AccessDeniedCard({ locale }: { locale: AppLocale }) {
  const copy = getAuthCopy(locale);

  return (
    <Card className="mx-auto mt-10 max-w-lg border-rose-200">
      <CardHeader>
        <CardTitle className="text-rose-800">{copy.accessDeniedTitle}</CardTitle>
        <CardDescription>{copy.accessDeniedDesc}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline">
          <Link href="/">{copy.navHome}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
