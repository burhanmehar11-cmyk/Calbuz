import { handlePaddleEvent } from "@/server/billing";
import { billingMock, verifyPaddleSignature } from "@/server/billing/paddle";

/**
 * Paddle notifications (subscription.*, transaction.completed, transaction.payment_failed).
 * Add this URL as a notification destination in Paddle and put its secret key in PADDLE_WEBHOOK_SECRET.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  const secret = process.env.PADDLE_WEBHOOK_SECRET?.trim() || (billingMock() ? "mock_paddle_secret" : "");
  if (!verifyPaddleSignature(raw, request.headers.get("paddle-signature"), secret)) {
    return Response.json({ error: "bad_signature" }, { status: 401 });
  }
  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }
  try {
    await handlePaddleEvent(event as Parameters<typeof handlePaddleEvent>[0]);
  } catch (e) {
    console.error("[billing] webhook failed", e);
    // Paddle retries on errors.
    return Response.json({ error: "failed" }, { status: 500 });
  }
  return Response.json({ ok: true });
}
