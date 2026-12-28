import { startCheckout, type PayProvider } from "@/server/payments";
import { backToBooking } from "@/server/payments/back";

/** The client's "Pay" button on their booking page (a form POST): off to Stripe or PayPal. */
export async function POST(request: Request) {
  const form = await request.formData();
  const token = String(form.get("token") ?? "");
  const provider = String(form.get("provider") ?? "") as PayProvider;
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(token) || (provider !== "stripe" && provider !== "paypal")) {
    return new Response("Bad request", { status: 400 });
  }
  const result = await startCheckout(token, provider);
  return "url" in result ? Response.redirect(result.url, 303) : backToBooking(token, result.error);
}
