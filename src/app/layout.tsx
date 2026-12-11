import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Noto_Naskh_Arabic } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const naskh = Noto_Naskh_Arabic({
  variable: "--font-naskh",
  subsets: ["arabic"],
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: { default: "CalBuz: bookings that buzz", template: "%s · CalBuz" },
  description:
    "Online booking for clinics, salons, tutors and consultants. WhatsApp links, PKR pricing, deposits and no-show tracking.",
  applicationName: "CalBuz",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CalBuz", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0A64F5",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${naskh.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
