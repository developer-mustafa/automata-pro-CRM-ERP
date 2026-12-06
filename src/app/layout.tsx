import type { Metadata } from "next";
import { Hind_Siliguri, Plus_Jakarta_Sans } from "next/font/google";
import { RealtimeRoot } from "@/components/realtime-root";
import { resolveServerLocale } from "@/lib/i18n/locale-server";
import { getPublicRealtimeUrl } from "@/lib/realtime/server";
import "./globals.css";

const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bengali",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-latin",
  display: "swap",
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "অটোমাটা প্রো সিআরএম | শিক্ষা ইআরপি বিক্রয় ও ফলো-আপ প্ল্যাটফর্ম",
  description:
    "বাংলাদেশের ৩৩,৮৫৩+ স্কুল, কলেজ ও মাদ্রাসার ব্যানবেইস ডাটাবেস ভিত্তিক শিক্ষা ইআরপি বিক্রয় ও ফলো-আপ ব্যবস্থাপনা সিআরএম।",
};

const themeInitScript = `
(function() {
  try {
    var mode = localStorage.getItem('crm-theme') || 'system';
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
  } catch (e) {}
})();
`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const realtimeUrl = getPublicRealtimeUrl();
  const locale = await resolveServerLocale();

  return (
    <html
      lang={locale}
      className={`${hindSiliguri.variable} ${plusJakarta.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen antialiased pb-16 lg:pb-0" suppressHydrationWarning>
        <RealtimeRoot realtimeUrl={realtimeUrl}>{children}</RealtimeRoot>
      </body>
    </html>
  );
}
