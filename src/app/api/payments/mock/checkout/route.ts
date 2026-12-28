import { connection } from "next/server";
import { mockLog } from "@/server/integrations/mock";
import { integrationsMock } from "@/server/integrations/providers";

/**
 * Stand-in for Stripe Checkout and PayPal's approval page when
 * INTEGRATIONS_MOCK=1: a page with Pay and Cancel.
 */
function check(request: Request, params: URLSearchParams) {
  const origin = new URL(request.url).origin;
  // A business's own booking domain sends its clients back there.
  const ours = (u: string) => u.startsWith(`${origin}/`) || /^https:\/\/[a-z0-9.-]+\/(b|api\/payments)\//.test(u);
  const id = params.get("id") ?? "";
  const success = params.get("success") ?? "";
  const cancel = params.get("cancel") ?? "";
  const ok = /^[A-Za-z0-9_-]{6,80}$/.test(id) && ours(success) && ours(cancel);
  return ok ? { id, success, cancel, provider: params.get("provider") === "paypal" ? "PayPal" : "Stripe" } : null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function GET(request: Request) {
  await connection();
  if (!integrationsMock()) return new Response("Not found", { status: 404 });
  const c = check(request, new URL(request.url).searchParams);
  if (!c) return new Response("Bad request", { status: 400 });
  const html = `<!doctype html><meta name="viewport" content="width=device-width"><title>Mock ${c.provider} checkout</title>
<body style="font-family:system-ui;max-width:28rem;margin:4rem auto;padding:0 1rem">
<h1>Mock ${c.provider} checkout</h1><p>Test mode: no money moves.</p>
<form method="post"><input type="hidden" name="id" value="${esc(c.id)}"><input type="hidden" name="success" value="${esc(c.success)}">
<input type="hidden" name="cancel" value="${esc(c.cancel)}"><input type="hidden" name="provider" value="${c.provider === "PayPal" ? "paypal" : "stripe"}">
<button type="submit">Pay</button> <a href="${esc(c.cancel)}">Cancel</a></form></body>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export async function POST(request: Request) {
  if (!integrationsMock()) return new Response("Not found", { status: 404 });
  const form = await request.formData();
  const params = new URLSearchParams();
  for (const k of ["id", "success", "cancel", "provider"]) params.set(k, String(form.get(k) ?? ""));
  const c = check(request, params);
  if (!c) return new Response("Bad request", { status: 400 });
  mockLog({ type: "mock_paid", id: c.id, provider: params.get("provider") });
  return Response.redirect(c.success, 303);
}
