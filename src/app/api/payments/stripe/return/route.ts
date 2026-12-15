import { hasPro, upgradeUrl } from "@/lib/access";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { integrationConnections } from "@/db/schema";
import { requireBusiness } from "@/server/auth";
import { getAccount } from "@/server/payments/stripe";

/** Back from Stripe's onboarding: is the account ready to take payments? */
export async function GET() {
  const { business } = await requireBusiness();
  if (!hasPro(business)) redirect(upgradeUrl());
  const conn = await db.query.integrationConnections.findFirst({
    where: and(eq(integrationConnections.businessId, business.id), eq(integrationConnections.provider, "stripe")),
  });
  if (!conn) redirect("/app/integrations?error=expired&provider=stripe");
  let ready = false;
  try {
    const a = await getAccount(conn.externalAccountId);
    ready = a.chargesEnabled;
    await db
      .update(integrationConnections)
      .set({ status: ready ? "active" : "pending", accountLabel: a.label, lastError: null, updatedAt: new Date() })
      .where(eq(integrationConnections.id, conn.id));
  } catch (err) {
    console.error("[payments] Stripe account check failed:", err instanceof Error ? err.message : err);
  }
  redirect(ready ? "/app/integrations?connected=stripe" : "/app/integrations?pending=stripe");
}
