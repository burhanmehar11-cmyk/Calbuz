import { hasPro } from "@/lib/access";
import { PlanLock } from "@/components/plan-lock";
import type { Metadata } from "next";
import { Suspense } from "react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { services } from "@/db/schema";
import { CopyButton } from "@/components/copy-button";
import { PageSkeleton } from "@/components/page-header";
import { requireBusiness } from "@/server/auth";
import { bookingPageUrl, clientUrl } from "@/server/messages";

export const metadata: Metadata = { title: "Share & embed" };

function Snippet({ title, hint, code }: { title: string; hint: string; code: string }) {
  return (
    <section className="card space-y-3 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">{title}</h2>
          <p className="text-sm text-muted">{hint}</p>
        </div>
        <CopyButton text={code} label="Copy code" />
      </div>
      <pre className="overflow-x-auto rounded-[10px] bg-night p-3 text-xs leading-relaxed text-white">
        <code>{code}</code>
      </pre>
    </section>
  );
}

async function Share() {
  const { business } = await requireBusiness();
  const list = await db.query.services.findMany({
    where: eq(services.businessId, business.id),
    orderBy: [asc(services.sortOrder), asc(services.name)],
  });
  const page = bookingPageUrl(business);
  const first = list.find((s) => s.active);
  const servicePage = first ? clientUrl(business, `/${business.slug}/${first.slug}`) : page;

  const inline = `<iframe src="${page}" title="Book with ${business.name}"
  style="width:100%;min-height:720px;border:0" loading="lazy"></iframe>`;
  const button = `<a href="${page}" target="_blank" rel="noopener"
  style="display:inline-block;padding:12px 22px;border-radius:12px;background:${business.brandColor ?? "#3B35E1"};color:#fff;font:700 16px sans-serif;text-decoration:none">
  Book now
</a>`;
  const signature = `<a href="${page}">Book a time with me</a>`;

  return (
    <div className="space-y-5">
      <section className="card space-y-2 p-5">
        <h2 className="font-bold">Your booking link</h2>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-[8px] bg-canvas px-2.5 py-1.5 text-sm">{page}</code>
          <CopyButton text={page} />
        </div>
        <p className="text-sm text-muted">
          Put it in your Instagram bio, WhatsApp Business profile, Google Business listing and email signature.
        </p>
      </section>
      {hasPro(business) ? <>
      <Snippet
        title="Show booking on your website"
        hint="Paste where the booking page should appear. Works with WordPress, Wix, Squarespace and Shopify (use an HTML or Embed block)."
        code={inline}
      />
      {first ? (
        <Snippet
          title={`Embed one service (${first.name})`}
          hint="Skip the service list and open straight on the times. Change the end of the link for another service."
          code={inline.replace(page, servicePage)}
        />
      ) : null}
      </> : <PlanLock feature="Website embeds" />}
      <Snippet title="Book now button" hint="A button that opens your booking page in a new tab." code={button} />
      <Snippet title="Email signature link" hint="Add to Gmail or Outlook signatures." code={signature} />
    </div>
  );
}

export default function SharePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Share />
    </Suspense>
  );
}
