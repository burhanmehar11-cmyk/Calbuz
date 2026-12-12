import { connection } from "next/server";
import { appOrigin } from "@/server/google";
import { settlePaypalOrder } from "@/server/payments";

/** PayPal sends the client back here after they approve (?token=<order id>); CalBuz captures the payment. */
export async function GET(request: Request) {
  await connection();
  const q = new URL(request.url).searchParams;
  const manage = q.get("b") ?? "";
  const order = q.get("token") ?? "";
  const origin = appOrigin(request.url);
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(manage)) return new Response("Bad request", { status: 400 });
  let state = "pending";
  try {
    const p = order ? await settlePaypalOrder(order) : undefined;
    if (p?.status === "paid") state = "paid";
    else if (p?.status === "failed") state = "failed";
  } catch (err) {
    console.error("[payments] PayPal capture failed:", err instanceof Error ? err.message : err);
    state = "failed";
  }
  return Response.redirect(`${origin}/b/${manage}?pay=${state}`, 303);
}
