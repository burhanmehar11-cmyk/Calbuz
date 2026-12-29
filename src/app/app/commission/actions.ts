"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { businesses, services, staff } from "@/db/schema";
import { hasTeam } from "@/lib/access";
import { readTerms } from "@/lib/commission";
import { dateKeyInZone, formatDay } from "@/lib/time";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { saveTerms } from "@/server/commission";

export type CommissionState = { error?: string; ok?: string } | undefined;

const NEEDS_TEAM = "Commission comes with Team.";

/** What one person earns, from a day on. */
export async function saveCommission(staffId: string, _: CommissionState, fd: FormData): Promise<CommissionState> {
  const { user, business } = await requireBusiness();
  if (!hasTeam(business)) return { error: NEEDS_TEAM };
  if (!z.uuid().safeParse(staffId).success) return { error: "This person wasn’t found." };
  const [person, own] = await Promise.all([
    db.query.staff.findFirst({ where: and(eq(staff.id, staffId), eq(staff.businessId, business.id)), columns: { id: true, name: true } }),
    db.select({ id: services.id, name: services.name }).from(services).where(eq(services.businessId, business.id)),
  ]);
  if (!person) return { error: "This person wasn’t found." };
  const read = readTerms(fd, own, business.currency, dateKeyInZone(new Date(), business.timezone));
  if ("error" in read) return read;
  await saveTerms(business.id, person.id, read);
  await recordEventSafe({
    key: "commission.saved", category: "customer", businessId: business.id, actor: { type: "user", id: user.id }, target: { type: "staff", id: person.id },
    channel: "web", result: "ok", metadata: { kind: read.terms.rate.kind, services: read.terms.services.length, from: read.fromDay },
  });
  refresh();
  return { ok: `Saved. This counts for ${person.name}’s visits from ${formatDay(read.fromDay)} on.` };
}

export async function saveCommissionSettings(_: CommissionState, fd: FormData): Promise<CommissionState> {
  const { user, business } = await requireBusiness();
  if (!hasTeam(business)) return { error: NEEDS_TEAM };
  const commission = { paidOnly: fd.has("paidOnly"), shown: fd.has("shown") };
  await db.update(businesses).set({ commission }).where(eq(businesses.id, business.id));
  await recordEventSafe({
    key: "commission.settings", category: "customer", businessId: business.id, actor: { type: "user", id: user.id }, channel: "web", result: "ok", metadata: { ...commission },
  });
  refresh();
  return { ok: "Saved." };
}
