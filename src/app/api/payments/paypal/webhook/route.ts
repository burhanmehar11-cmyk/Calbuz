import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { integrationsMock } from "@/server/integrations/providers";
import { settlePaypalCapture, settlePaypalOrder } from "@/server/payments";
import { paypalWebhookId, verifyPaypalWebhook } from "@/server/payments/paypal";

/**
 * PayPal webhook, for payments finished after the client left: register it in
 * the PayPal app with CHECKOUT.ORDER.APPROVED, PAYMENT.CAPTURE.COMPLETED and
 * PAYMENT.CAPTURE.DENIED, and put its ID in PAYPAL_WEBHOOK_ID.
 */
export async function POST(request: Request) {
  const mock = integrationsMock();
  if (!mock && !paypalWebhookId()) return new Response("Webhook not set up", { status: 503 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- PayPal's event JSON
  let event: { event_type?: string; resource?: any };
  try {
    event = await request.json();
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (!mock && !(await verifyPaypalWebhook(request.headers, event))) return new Response("Bad signature", { status: 400 });
  const r = event.resource ?? {};
  try {
    switch (event.event_type) {
      case "CHECKOUT.ORDER.APPROVED":
        if (typeof r.id === "string") await settlePaypalOrder(r.id);
        break;
      case "PAYMENT.CAPTURE.COMPLETED":
        if (typeof r.custom_id === "string" && typeof r.id === "string") await settlePaypalCapture(r.custom_id, r.id);
        break;
      case "PAYMENT.CAPTURE.DENIED":
        if (typeof r.custom_id === "string" && /^[0-9a-f-]{36}$/i.test(r.custom_id)) {
          await db.update(payments).set({ status: "failed" }).where(and(eq(payments.id, r.custom_id), eq(payments.status, "pending")));
        }
        break;
    }
  } catch (err) {
    console.error("[payments] PayPal webhook failed:", event.event_type, err instanceof Error ? err.message : err);
    return new Response("Try again", { status: 500 }); // PayPal retries
  }
  return Response.json({ received: true });
}
