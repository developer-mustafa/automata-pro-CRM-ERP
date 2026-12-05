"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAuthCopy, type AppLocale } from "@/lib/i18n/dictionary";

export function ForgotPasswordForm({ locale }: { locale: AppLocale }) {
  const copy = getAuthCopy(locale);
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error ?? "Request failed");
        return;
      }
      setSubmitted(true);
    } catch {
      setErrorMsg("Request failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>{copy.forgotTitle}</CardTitle>
        <CardDescription>{copy.forgotDesc}</CardDescription>
      </CardHeader>
      <CardContent>
        {submitted ? (
          <div className="space-y-4">
            <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              {copy.forgotSuccess}
            </p>
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">{copy.backToLogin}</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="reset-email">{copy.email}</Label>
              <Input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            {errorMsg ? (
              <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {errorMsg}
              </p>
            ) : null}

            <Button type="submit" disabled={loading} className="w-full">
              {copy.forgotSubmit}
            </Button>

            <div className="text-center">
              <Link
                href="/login"
                className="text-xs font-medium text-slate-600 underline hover:text-slate-900"
              >
                {copy.backToLogin}
              </Link>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
