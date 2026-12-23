import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { members } from "@/db/schema";
import { bookingsAccount } from "@/server/bookings-api";
import { apiMember } from "@/server/members";

const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

async function load(request: Request, ctx: RouteContext<"/api/v1/members/[id]">) {
  const account = await bookingsAccount(request);
  if (!account) return { error: fail("unauthorized", 401) };
  if (!account.team) return { error: fail("team_plan_required", 403) };
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return { error: fail("not_found", 404) };
  const m = await db.query.members.findFirst({ where: and(eq(members.id, id), eq(members.businessId, account.id)) });
  return m ? { account, m } : { error: fail("not_found", 404) };
}

/** GET /api/v1/members/{id} */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/members/[id]">) {
  const r = await load(request, ctx);
  return r.error ?? Response.json({ member: apiMember(r.account, r.m) }, { headers });
}

const patch = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.email().max(200).optional(),
  externalId: z.string().trim().max(120).nullable().optional(),
  active: z.boolean().optional(),
});

/** PATCH /api/v1/members/{id} {active?, name?, email?, externalId?}: e.g. {"active": false} when a membership ends. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/v1/members/[id]">) {
  const r = await load(request, ctx);
  if (r.error) return r.error;
  const body = patch.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid", issues: body.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400, headers });
  const { email, ...rest } = body.data;
  try {
    const [m] = await db.update(members)
      .set({ ...rest, ...(email ? { email: email.toLowerCase() } : {}), updatedAt: new Date() })
      .where(eq(members.id, r.m.id)).returning();
    return Response.json({ member: apiMember(r.account, m) }, { headers });
  } catch {
    return fail("email_taken", 409);
  }
}

/** DELETE /api/v1/members/{id}: removes the member; their link stops working. Past bookings stay. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/v1/members/[id]">) {
  const r = await load(request, ctx);
  if (r.error) return r.error;
  await db.delete(members).where(eq(members.id, r.m.id));
  return new Response(null, { status: 204, headers });
}
