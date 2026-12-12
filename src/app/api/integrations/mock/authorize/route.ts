import { redirect } from "next/navigation";
import { connection } from "next/server";
import { integrationsMock } from "@/server/integrations/providers";

/**
 * Stand-in for a provider's consent screen when INTEGRATIONS_MOCK=1
 * (development and tests only): says yes at once and goes back with a code.
 */
export async function GET(request: Request) {
  await connection(); // decided per request, never prerendered
  if (!integrationsMock()) return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams;
  const back = params.get("redirect_uri");
  const state = params.get("state");
  if (!back || !state || new URL(back).origin !== new URL(request.url).origin) return new Response("Bad request", { status: 400 });
  redirect(`${back}?code=mock-code&state=${encodeURIComponent(state)}`);
}
