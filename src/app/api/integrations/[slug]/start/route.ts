import { hasPro, upgradeUrl } from "@/lib/access";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireBusiness } from "@/server/auth";
import { appOrigin } from "@/server/google";
import { COOKIE_PATH, INTEGRATION_COOKIE, startConnect } from "@/server/integrations/oauth";
import { missingSetup, providerBySlug } from "@/server/integrations/providers";

/** Sends the owner to Google, Microsoft or Zoom to connect an account. */
export async function GET(request: Request, ctx: RouteContext<"/api/integrations/[slug]/start">) {
  const { slug } = await ctx.params;
  const provider = providerBySlug(slug);
  if (!provider) return new Response("Not found", { status: 404 });
  const { business } = await requireBusiness();
  if (!hasPro(business) && provider.kind !== "calendar") redirect(upgradeUrl());
  if (missingSetup(provider).length) redirect(`/app/integrations?error=setup&provider=${provider.slug}`);
  const origin = appOrigin(request.url);
  const { url, pending } = startConnect(origin, provider, business.id);
  (await cookies()).set(INTEGRATION_COOKIE, JSON.stringify(pending), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax", // sent on the provider's top-level redirect back to us
    path: COOKIE_PATH,
    maxAge: 10 * 60,
  });
  redirect(url);
}
