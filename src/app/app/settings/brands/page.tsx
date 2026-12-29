import type { Metadata } from "next";
import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { BusinessAvatar } from "@/components/business-avatar";
import { PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { requireBusiness } from "@/server/auth";
import { BRAND_LIMIT, brandRoom, listBrands, mainOf } from "@/server/brands";
import { bookingPageUrl } from "@/server/messages";
import { switchBrand } from "./actions";
import { BrandForm } from "./brand-form";

export const metadata: Metadata = { title: "Brands" };

async function Brands() {
  const { user, business } = await requireBusiness();
  const brands = await listBrands(user.id);
  const main = mainOf(brands);
  const room = brandRoom(brands);
  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-bold">Your brands</h2>
        <p className="mb-4 text-sm text-muted">
          Each brand has its own booking page, link, logo, services, team and settings, all under this one login. Brands share your
          main workspace&rsquo;s plan. Up to {BRAND_LIMIT} brands.
        </p>
        <ul className="divide-y divide-line rounded-[12px] border border-line" data-testid="brand-list">
          {brands.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 p-3" data-testid="brand-row">
              <BusinessAvatar name={b.name} logoId={b.logoId} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {b.name}
                  {b.id === main?.id ? <span className="ml-2 rounded-full bg-tint px-2 py-0.5 text-xs font-bold text-brand">Main</span> : null}
                </p>
                <a href={`/${b.slug}`} target="_blank" className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
                  {bookingPageUrl(b).replace(/^https?:\/\//, "")} <ExternalLink size={11} />
                </a>
              </div>
              {b.id === business.id ? (
                <span className="text-sm font-semibold text-muted" data-testid="brand-current">Open now</span>
              ) : (
                <form action={switchBrand}>
                  <input type="hidden" name="id" value={b.id} />
                  <button className="btn-secondary btn-sm">Switch to {b.name}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>
      {room.ok ? (
        <section className="card p-5">
          <h2 className="font-bold">Add a brand</h2>
          <p className="mb-4 text-sm text-muted">It starts with the same country, time zone and contact settings as {business.name}. You can change them after.</p>
          <BrandForm />
        </section>
      ) : room.reason === "team" ? (
        <PlanLock feature="Several brands under one login" team />
      ) : (
        <p className="text-sm text-muted">You have {BRAND_LIMIT} brands, the most one login can hold. Need more? Contact support.</p>
      )}
    </div>
  );
}

export default function BrandsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Brands />
    </Suspense>
  );
}
