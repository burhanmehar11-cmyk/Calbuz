import { hasPro, upgradeUrl } from "@/lib/access";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireBusiness } from "@/server/auth";
import { appOrigin } from "@/server/google";
import { COOKIE_PATH, finishConnect, INTEGRATION_COOKIE, IntegrationError, type PendingConnect } from "@/server/integrations/oauth";
import { providerBySlug } from "@/server/integrations/providers";

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The provider sends the owner back here with a one-time code. */
export async function GET(request: Request, ctx: RouteContext<"/api/integrations/[slug]/callback">) {
  const { slug } = await ctx.params;
  const provider = providerBySlug(slug);
  if (!provider) return new Response("Not found", { status: 404 });
  const { business } = await requireBusiness();
  if (!hasPro(business) && provider.kind !== "calendar") redirect(upgradeUrl());
  const params = new URL(request.url).searchParams;
  const store = await cookies();
  const raw = store.get(INTEGRATION_COOKIE)?.value;
  store.delete({ name: INTEGRATION_COOKIE, path: COOKIE_PATH });

  if (params.get("error")) redirect(`/app/integrations?error=cancelled&provider=${slug}`);
  let pending: PendingConnect | null = null;
  try {
    pending = raw ? (JSON.parse(raw) as PendingConnect) : null;
  } catch {
    pending = null;
  }
  const code = params.get("code");
  const state = params.get("state");
  if (
    !pending ||
    !code ||
    !state ||
    !same(state, pending.state) ||
    pending.provider !== provider.provider ||
    pending.businessId !== business.id
  ) {
    redirect(`/app/integrations?error=expired&provider=${slug}`);
  }
  let destination = `/app/integrations?connected=${slug}`;
  try {
    await finishConnect(appOrigin(request.url), pending, code);
  } catch (err) {
    console.error(`[integrations] ${provider.name} connect failed:`, err instanceof Error ? err.message : err);
    const reason = err instanceof IntegrationError ? err.code : "failed";
    destination = reason === "calendar_limit" ? "/app/integrations?error=calendar_limit" : `/app/integrations?error=failed&provider=${slug}&code=${encodeURIComponent(reason)}`;
  }
  redirect(destination);
}
