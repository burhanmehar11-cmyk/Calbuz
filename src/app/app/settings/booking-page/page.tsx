import type { Metadata } from "next";
import { Suspense } from "react";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { services, staff } from "@/db/schema";
import { PageSkeleton } from "@/components/page-header";
import { planTier } from "@/lib/access";
import { formatMoney } from "@/lib/money";
import { requireBusiness } from "@/server/auth";
import { COLORS } from "../tools/colors";
import { DesignEditor, type PreviewService } from "./design-editor";

export const metadata: Metadata = { title: "Booking page" };

const SAMPLE: PreviewService[] = [
  { id: "a", name: "Consultation", color: "#3B35E1", meta: "30 min · Free", description: null },
  { id: "b", name: "Full session", color: "#0F766E", meta: "1 hr", description: null },
];

async function Editor() {
  const { business: b } = await requireBusiness();
  const [list, team] = await Promise.all([
    db
      .select()
      .from(services)
      .where(and(eq(services.businessId, b.id), eq(services.active, true)))
      .orderBy(asc(services.sortOrder), asc(services.name))
      .limit(4),
    db
      .select({ name: staff.name })
      .from(staff)
      .where(and(eq(staff.businessId, b.id), eq(staff.active, true)))
      .orderBy(asc(staff.sortOrder), asc(staff.name))
      .limit(4),
  ]);
  const preview: PreviewService[] = list.map((s) => ({
    id: s.id,
    name: s.name,
    color: s.color,
    description: s.description,
    meta: `${s.durationMinutes} min · ${s.priceMinor > 0 ? formatMoney(s.priceMinor, b.currency) : "Free"}`,
  }));
  return (
    <DesignEditor
      tier={planTier(b)}
      name={b.name}
      slug={b.slug}
      headline={b.brandHeadline ?? ""}
      color={b.brandColor ?? COLORS[0]}
      saved={b.bookingDesign}
      presets={COLORS}
      services={preview.length ? preview : SAMPLE}
      team={team.map((t) => t.name)}
    />
  );
}

export default function BookingPageDesign() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Editor />
    </Suspense>
  );
}
