import { connection } from "next/server";
import { billingMock, mockSubscriptionData, mockSubscriptions, mockTransaction, signPaddleBody, type MockSub } from "@/server/billing/paddle";

/**
 * Stands in for Paddle checkout and the customer portal when INTEGRATIONS_MOCK=1
 * (development and tests): Pay and Cancel send signed webhooks to our own
 * webhook route, the way Paddle would.
 */

const subs = mockSubscriptions;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const page = (title: string, body: string) =>
  new Response(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="font-family:system-ui;max-width:420px;margin:48px auto;padding:0 16px"><h1>${esc(title)}</h1>${body}</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );

export async function GET(request: Request) {
  await connection();
  if (!billingMock()) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const txn = url.searchParams.get("txn");
  const portal = url.searchParams.get("portal");
  if (txn) {
    const t = mockTransaction(txn);
    if (!t) return new Response("Unknown checkout", { status: 404 });
    return page(
      "Mock Paddle checkout",
      `<p>Price <code>${esc(t.priceId)}</code></p>
<form method="post"><input type="hidden" name="txn" value="${esc(txn)}"><button name="action" value="pay">Pay</button>
<button name="action" value="close">Close</button></form>`,
    );
  }
  if (portal !== null) {
    return page(
      "Mock Paddle portal",
      `<form method="post"><input type="hidden" name="sub" value="${esc(portal)}">
<button name="action" value="cancel">Cancel subscription</button> <button name="action" value="end">End now</button>
<button name="action" value="back">Back</button></form>`,
    );
  }
  return new Response("Not found", { status: 404 });
}

export async function POST(request: Request) {
  if (!billingMock()) return new Response("Not found", { status: 404 });
  const origin = new URL(request.url).origin;
  const fd = await request.formData();
  const action = String(fd.get("action"));
  const back = `${origin}/app/settings/billing`;

  async function send(type: string, data: Record<string, unknown>) {
    const raw = JSON.stringify({
      event_id: `evt_mock_${crypto.randomUUID()}`,
      event_type: type,
      occurred_at: new Date().toISOString(),
      notification_id: `ntf_mock_${crypto.randomUUID()}`,
      data,
    });
    const res = await fetch(`${origin}/api/billing/paddle/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Paddle-Signature": signPaddleBody(raw, process.env.PADDLE_WEBHOOK_SECRET?.trim() || "mock_paddle_secret") },
      body: raw,
    });
    if (!res.ok) throw new Error(`webhook ${res.status}`);
  }
  const subData = (id: string, s: MockSub, status: string, cancel: boolean) =>
    mockSubscriptionData(id, s, status, cancel) as unknown as Record<string, unknown>;

  if (action === "pay") {
    const txn = String(fd.get("txn"));
    const t = mockTransaction(txn);
    if (!t) return new Response("Unknown checkout", { status: 404 });
    const id = `sub_mock_${txn.slice(-8)}`;
    const ends = new Date(Date.now() + (t.priceId.endsWith("year") ? 365 : 30) * 86_400_000).toISOString();
    const s = { ...t, endsAt: ends };
    subs().set(id, s);
    await send("subscription.created", subData(id, s, "active", false));
    await send("transaction.completed", {
      id: txn,
      customer_id: t.customerId,
      custom_data: { business_id: t.businessId },
      currency_code: "USD",
      details: { totals: { grand_total: t.priceId.includes("team") ? "1600" : "800" } },
    });
    return Response.redirect(`${back}?checkout=done`, 303);
  }
  if (action === "cancel" || action === "end") {
    const id = String(fd.get("sub"));
    const s = subs().get(id);
    if (s) await send(action === "end" ? "subscription.canceled" : "subscription.updated", subData(id, s, action === "end" ? "canceled" : "active", action === "cancel"));
  }
  return Response.redirect(back, 303);
}
