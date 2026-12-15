import { hasPro, upgradeUrl } from "@/lib/access";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { integrationConnections } from "@/db/schema";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { appOrigin } from "@/server/google";
import { IntegrationError } from "@/server/integrations/oauth";
import { createAccount, onboardingLink, stripeMissingSetup } from "@/server/payments/stripe";

/**
 * Connect Stripe: makes the business's Stripe account (once) and sends the
 * owner to Stripe's onboarding pages. Stripe sends them back to /return, or
 * here again (refresh_url) if the link expired.
 */
export async function GET(request: Request) {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) redirect(upgradeUrl());
  if (stripeMissingSetup().length) redirect("/app/integrations?error=setup&provider=stripe");
  const origin = appOrigin(request.url);
  let destination: string;
  try {
    let conn = await db.query.integrationConnections.findFirst({
      where: and(eq(integrationConnections.businessId, business.id), eq(integrationConnections.provider, "stripe")),
    });
    if (!conn) {
      const account = await createAccount({ country: business.country, email: user.email, businessName: business.name, businessId: business.id });
      [conn] = await db
        .insert(integrationConnections)
        .values({ businessId: business.id, provider: "stripe", externalAccountId: account, accountLabel: business.name, status: "pending" })
        .returning();
      await recordEventSafe({
        key: "integration.connected",
        category: "customer",
        businessId: business.id,
        actor: { type: "user", id: user.id },
        target: { type: "integration", id: conn.id },
        channel: "web",
        result: "pending",
        metadata: { provider: "stripe" },
      });
    }
    destination = await onboardingLink(conn.externalAccountId, `${origin}/api/payments/stripe/connect`, `${origin}/api/payments/stripe/return`);
  } catch (err) {
    console.error("[payments] Stripe connect failed:", err instanceof Error ? err.message : err);
    const code = err instanceof IntegrationError ? err.code : "failed";
    const message = err instanceof Error ? err.message : "";
    const reason = /country/i.test(message) || code === "country_unsupported" ? "country" : "failed";
    destination = `/app/integrations?error=${reason}&provider=stripe&code=${encodeURIComponent(code)}`;
  }
  redirect(destination);
}
