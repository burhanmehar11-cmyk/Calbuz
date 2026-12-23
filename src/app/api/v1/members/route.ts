import { and, asc, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { members } from "@/db/schema";
import { recordEventSafe } from "@/server/activity";
import { bookingsAccount } from "@/server/bookings-api";
import { apiMember, MEMBER_LIMIT, memberCount, upsertMember } from "@/server/members";

const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

/**
 * GET /api/v1/members[?email=…|external_id=…][&after=<id>]: members, 100 a page, each with their personal booking link.
 * POST /api/v1/members {email, name, externalId?, active?}: add a member, or update the one with that email.
 */
export async function GET(request: Request) {
  const account = await bookingsAccount(request);
  if (!account) return fail("unauthorized", 401);
  if (!account.team) return fail("team_plan_required", 403);
  const q = new URL(request.url).searchParams;
  const email = q.get("email")?.trim().toLowerCase();
  const ext = q.get("external_id")?.trim();
  const after = q.get("after");
  if (after && !z.uuid().safeParse(after).success) return fail("invalid_cursor", 400);
  const rows = await db.query.members.findMany({
    where: and(
      eq(members.businessId, account.id),
      email ? eq(members.email, email.slice(0, 200)) : undefined,
      ext ? eq(members.externalId, ext.slice(0, 120)) : undefined,
      after ? gt(members.id, after) : undefined,
    ),
    orderBy: asc(members.id),
    limit: 101,
  });
  const page = rows.slice(0, 100);
  return Response.json({ members: page.map((m) => apiMember(account, m)), next: rows.length > 100 ? page.at(-1)!.id : null }, { headers });
}

const memberBody = z.object({
  email: z.email().max(200),
  name: z.string().trim().min(1).max(120),
  externalId: z.string().trim().max(120).nullable().optional(),
  active: z.boolean().optional(),
});

export async function POST(request: Request) {
  const account = await bookingsAccount(request);
  if (!account) return fail("unauthorized", 401);
  if (!account.team) return fail("team_plan_required", 403);
  const body = memberBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid", issues: body.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400, headers });
  const existing = await db.query.members.findFirst({
    where: and(eq(members.businessId, account.id), eq(members.email, body.data.email.toLowerCase())), columns: { id: true },
  });
  if (!existing && (await memberCount(account.id)) >= MEMBER_LIMIT) return fail("member_limit", 409);
  const m = await upsertMember(account.id, body.data);
  await recordEventSafe({
    key: "member.api_saved", category: "customer", businessId: account.id, actor: { type: "system", id: "api" },
    target: { type: "member", id: m.id }, channel: "api", result: "ok", metadata: { created: !existing, active: m.active },
  });
  return Response.json({ member: apiMember(account, m) }, { status: existing ? 200 : 201, headers });
}
