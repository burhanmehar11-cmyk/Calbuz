import { appOrigin } from "@/server/google";
import { startCheckout, type PayProvider } from "@/server/payments";

/** The client's "Pay" button on their booking page (a form POST): off to Stripe or PayPal. */
export async function POST(request: Request) {
  const form = await request.formData();
  const token = String(form.get("token") ?? "");
  const provider = String(form.get("provider") ?? "") as PayProvider;
  const origin = appOrigin(request.url);
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(token) || (provider !== "stripe" && provider !== "paypal")) {
    return new Response("Bad request", { status: 400 });
  }
  const result = await startCheckout(origin, token, provider);
  const to = "url" in result ? result.url : `${origin}/b/${token}?pay=${result.error}`;
  return Response.redirect(to, 303);
}
