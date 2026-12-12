import { connection } from "next/server";
import { appOrigin } from "@/server/google";
import { settleStripeSession } from "@/server/payments";

/** Stripe Checkout sends the client back here; the payment is checked with Stripe, not taken from the URL. */
export async function GET(request: Request) {
  await connection();
  const q = new URL(request.url).searchParams;
  const token = q.get("b") ?? "";
  const session = q.get("session_id") ?? "";
  const origin = appOrigin(request.url);
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(token)) return new Response("Bad request", { status: 400 });
  let state = "pending";
  try {
    const p = session ? await settleStripeSession(session) : undefined;
    if (p?.status === "paid") state = "paid";
  } catch (err) {
    console.error("[payments] Stripe return check failed:", err instanceof Error ? err.message : err);
  }
  return Response.redirect(`${origin}/b/${token}?pay=${state}`, 303);
}
