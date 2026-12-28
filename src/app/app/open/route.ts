import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { siteOrigin } from "@/lib/seo";
import { requireUser } from "@/server/auth";
import { openBrand } from "@/server/brands";

/** Where a phone notification leads for an owner with several brands: a dashboard page, in the brand it is about. */
export async function GET(request: Request) {
  const user = await requireUser();
  const asked = new URL(request.url).searchParams;
  await openBrand(user.id, asked.get("brand"));
  const to = new URL(safeNext(asked.get("to")) ?? "/app", siteOrigin);
  redirect(/^\/app(\/|$)/.test(to.pathname) ? to.pathname + to.search : "/app");
}
