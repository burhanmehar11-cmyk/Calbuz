import { siteOrigin } from "@/lib/seo";
import type { Metadata, Viewport } from "next";
import { DM_Mono, DM_Sans, Fraunces, Noto_Naskh_Arabic, Nunito, Space_Grotesk } from "next/font/google";
import { THEME_SCRIPT } from "@/lib/theme";
import { SPLASH_SCRIPT } from "@/lib/signin-splash";
import { SigninSplash } from "@/components/signin-splash";
import { Suspense } from "react";
import { SigninSplashWatcher } from "@/components/signin-splash-watcher";
import { Clarity } from "@/components/clarity";
import "./globals.css";

// Brand type: DM Sans for everything, DM Mono for times and time zones.
const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin", "latin-ext"],
});

const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
});

const naskh = Noto_Naskh_Arabic({
  variable: "--font-naskh",
  subsets: ["arabic"],
  weight: ["400", "600"],
});

// Booking page template fonts. Not preloaded: a browser fetches one only on a page that uses it.
const grotesk = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin", "latin-ext"], preload: false });
const rounded = Nunito({ variable: "--font-rounded", subsets: ["latin", "latin-ext"], preload: false });
const serif = Fraunces({ variable: "--font-serif", subsets: ["latin", "latin-ext"], preload: false });

export const metadata: Metadata = {
  // Absolute links in link previews (Open Graph images) use the public address.
  metadataBase: new URL(siteOrigin),
  title: { default: "CalBuz: bookings that buzz", template: "%s · CalBuz" },
  description:
    "Online booking for salons, clinics, tutors and coaches worldwide. Clients book in their own time zone, with reminders, deposits and no-show tracking.",
  applicationName: "CalBuz",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CalBuz", statusBarStyle: "default" },
  // Google Search Console ownership check (needed for Google's OAuth app verification).
  // Search Console (Google) and Bing Webmaster Tools ownership checks.
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION?.trim() ? { google: process.env.GOOGLE_SITE_VERIFICATION.trim() } : {}),
    ...(process.env.BING_SITE_VERIFICATION?.trim() ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION.trim() } } : {}),
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F7FC" },
    { media: "(prefers-color-scheme: dark)", color: "#0E0F17" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${dmMono.variable} ${naskh.variable} ${grotesk.variable} ${rounded.variable} ${serif.variable} h-full antialiased`}
      // The theme script adds .dark before React loads.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SPLASH_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <SigninSplash />
        <Suspense fallback={null}>
          <SigninSplashWatcher />
        </Suspense>
        {children}
        <Clarity />
      </body>
    </html>
  );
}
