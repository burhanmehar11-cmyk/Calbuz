import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { and, asc, eq, gt } from "drizzle-orm";
import { PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { db } from "@/db";
import { services } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { currencyDigits } from "@/lib/money";
import { suggestTaxName } from "@/lib/tax";
import { requireBusiness } from "@/server/auth";
import { nextNumber } from "@/server/invoices";
import { InvoicesForm, TaxForm } from "./forms";

export const metadata: Metadata = { title: "Tax & invoices" };

async function Invoicing() {
  const { business } = await requireBusiness();
  const pro = hasPro(business);
  // A tax that's set stays on the prices after a downgrade, so there has to be a way to change it.
  if (!pro && !business.tax)
    return (
      <>
        <PlanLock feature="Add tax to your prices and send invoices" />
        <p className="mt-4 text-[15px] text-muted">There’s no tax on your prices now.</p>
      </>
    );
  const [next, example] = await Promise.all([
    nextNumber(business.id),
    db.query.services.findFirst({
      where: and(eq(services.businessId, business.id), eq(services.active, true), eq(services.taxFree, false), gt(services.priceMinor, 0)),
      orderBy: [asc(services.sortOrder), asc(services.name)],
      columns: { name: true, priceMinor: true },
    }),
  ]);
  const saved = business.invoicing;
  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-bold">Tax on your prices</h2>
        <p className="mb-5 mt-1 max-w-2xl text-sm text-muted">For businesses that charge VAT, GST or a sales tax. Not registered for one? Then leave it at “No tax”.</p>
        <TaxForm
          tax={business.tax}
          suggested={suggestTaxName(business.country)}
          currency={business.currency}
          example={example ?? { name: "A service", priceMinor: 100 * 10 ** currencyDigits(business.currency) }}
        />
      </section>
      {pro ? (
        <section className="card p-5">
          <h2 className="font-bold">Invoices</h2>
          <p className="mb-5 mt-1 max-w-2xl text-sm text-muted">
            Press “Invoice” on a booking and it’s made for you, with the tax worked out. You find them all under{" "}
            <Link href="/app/invoices" className="font-semibold text-brand hover:underline">Invoices</Link>, ready to print, email or download for your bookkeeper.
          </p>
          <InvoicesForm
            started={!!saved}
            next={next}
            name={saved?.name ?? business.name}
            details={saved?.details ?? business.address ?? ""}
            taxNumber={saved?.taxNumber ?? ""}
            taxTitle={saved?.taxTitle ?? false}
            days={saved?.days ?? null}
            note={saved?.note ?? ""}
            clients={saved?.clients ?? true}
            auto={!!saved?.autoSince}
          />
        </section>
      ) : (
        <PlanLock feature="Invoices for your bookings" />
      )}
    </div>
  );
}

export default function InvoicingPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Invoicing />
    </Suspense>
  );
}
