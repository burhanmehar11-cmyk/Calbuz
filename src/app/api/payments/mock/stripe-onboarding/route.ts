import { connection } from "next/server";
import { mockLog } from "@/server/integrations/mock";
import { integrationsMock } from "@/server/integrations/providers";

/** Stand-in for Stripe's onboarding pages when INTEGRATIONS_MOCK=1: finishes at once. */
export async function GET(request: Request) {
  await connection();
  if (!integrationsMock()) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const account = url.searchParams.get("account");
  const back = url.searchParams.get("return");
  if (!account || !back || new URL(back).origin !== url.origin) return new Response("Bad request", { status: 400 });
  if (url.searchParams.get("finish") !== "no") mockLog({ type: "stripe_onboarded", id: account });
  return Response.redirect(back, 303);
}
