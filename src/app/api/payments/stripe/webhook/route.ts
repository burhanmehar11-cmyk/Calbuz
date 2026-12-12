import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnections } from "@/db/schema";
import { markBroken } from "@/server/integrations/oauth";
import { settleStripeSession } from "@/server/payments";
import { accountFromEvent, sessionFromEvent, stripeWebhookSecret, verifyStripeSignature } from "@/server/payments/stripe";

/**
 * Stripe Connect webhook: events from the businesses' accounts. Register it in
 * Stripe (Developers → Webhooks → "Events on Connected accounts") with
 * checkout.session.completed, checkout.session.async_payment_succeeded,
 * checkout.session.async_payment_failed, checkout.session.expired,
 * account.updated and account.application.deauthorized.
 */
export async function POST(request: Request) {
  const secret = stripeWebhookSecret();
  if (!secret) return new Response("Webhook not set up", { status: 503 });
  const raw = await request.text();
  if (!verifyStripeSignature(raw, request.headers.get("stripe-signature"), secret)) return new Response("Bad signature", { status: 400 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Stripe's event JSON
  let event: { type?: string; account?: string; data?: { object?: any } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const obj = event.data?.object ?? {};
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.expired":
        await settleStripeSession(obj.id, sessionFromEvent(obj));
        break;
      case "checkout.session.async_payment_failed":
        await settleStripeSession(obj.id, { ...sessionFromEvent(obj), paid: false, status: "expired" });
        break;
      case "account.updated": {
        const a = accountFromEvent(obj);
        const conn = await db.query.integrationConnections.findFirst({ where: eq(integrationConnections.externalAccountId, a.id) });
        if (conn && conn.provider === "stripe" && conn.status !== "error") {
          await db
            .update(integrationConnections)
            .set({ status: a.chargesEnabled ? "active" : "pending", accountLabel: a.label, updatedAt: new Date() })
            .where(eq(integrationConnections.id, conn.id));
        }
        break;
      }
      case "account.application.deauthorized": {
        const conn = event.account
          ? await db.query.integrationConnections.findFirst({ where: eq(integrationConnections.externalAccountId, event.account) })
          : undefined;
        if (conn && conn.provider === "stripe") await markBroken(conn, "deauthorized");
        break;
      }
    }
  } catch (err) {
    console.error("[payments] Stripe webhook failed:", event.type, err instanceof Error ? err.message : err);
    return new Response("Try again", { status: 500 }); // Stripe retries
  }
  return Response.json({ received: true });
}
