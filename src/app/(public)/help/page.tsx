import Link from "next/link";
import { ArrowUpRight, BookOpen } from "lucide-react";
import { guides } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "/help", "Appointment scheduling guides and comparisons",
  "Learn how to take bookings on your website, sync calendars and send reminders. Compare scheduling apps for your business.",
);

export default function GuidesPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-14 sm:py-20">
      <header className="max-w-3xl">
        <p className="flex items-center gap-2 font-bold text-brand"><BookOpen size={20} /> CalBuz guides</p>
        <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-6xl">Appointment scheduling guides</h1>
        <p className="mt-5 text-lg text-muted">Build your booking page, compare scheduling apps and plan a day that runs on time.</p>
      </header>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {guides.map(({ slug, title, description, category }, i) => (
          <Link key={slug} href={`/help/${slug}`}
            className={`group rounded-3xl border p-7 transition-colors hover:border-brand ${i === 0 ? "border-tint bg-tint" : "border-line"}`}>
            <span className="flex items-center justify-between gap-3 text-sm font-bold text-brand">
              {category} <ArrowUpRight className="transition-transform group-hover:translate-x-1" />
            </span>
            <h2 className="mt-5 text-2xl font-bold tracking-tight">{title}</h2>
            <p className="mt-3 leading-relaxed text-muted">{description}</p>
          </Link>
        ))}
      </div>
      <p className="mt-10">Need help with an existing booking? <Link className="font-semibold text-brand" href="/support">Visit support →</Link></p>
    </div>
  );
}
