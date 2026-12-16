import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, supportMessages, supportTickets, users, type SupportTicket } from "@/db/schema";
import { recordEventSafe } from "./activity";
import { sendMail } from "./email";
import { appUrl } from "./messages";
import { notify } from "./notifications";
import { adminAlertRecipients, helloAddress, helloFrom, letter, supportInbox } from "./platform-email";

/**
 * Help requests from account holders to the CalBuz team. Both sides write in
 * the app; emails from hello@ let each side know there's something new.
 */

export const SUPPORT_CATEGORIES = [
  { id: "question", label: "A question" },
  { id: "problem", label: "Something isn't working" },
  { id: "billing", label: "Billing or my plan" },
  { id: "idea", label: "An idea or request" },
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]["id"];
export const categoryLabel = (id: string) => SUPPORT_CATEGORIES.find((c) => c.id === id)?.label ?? id;

export class SupportError extends Error {}

function cleanBody(body: string): string {
  const v = body.replace(/\r\n/g, "\n").trim();
  if (v.length < 2) throw new SupportError("Please write a message.");
  if (v.length > 5000) throw new SupportError("Please keep it under 5,000 characters.");
  return v;
}

const ticketLabel = (t: Pick<SupportTicket, "number" | "subject">) => `#${t.number} ${t.subject}`;

/** Best effort: a missed email never loses the message, which is in the app. */
async function mail(to: string, subject: string, body: ReturnType<typeof letter>, replyTo: string) {
  try {
    await sendMail({ from: helloFrom(), to, replyTo, subject, ...body });
  } catch (err) {
    console.error("[support] email failed", subject, err);
  }
}

async function announceToTeam(ticket: SupportTicket, user: { name: string; email: string }, body: string, isNew: boolean) {
  // The support inbox and the admins' own addresses, each once.
  const to = [...new Set([supportInbox(), ...adminAlertRecipients()].map((a) => a.toLowerCase()))].join(", ");
  await mail(
    to,
    `${isNew ? "You have a new support request" : "New reply on support request"}: ${ticketLabel(ticket)}`,
    letter(
      isNew ? `New request from ${user.name}` : `${user.name} replied`,
      [`${categoryLabel(ticket.category)} · ${user.email}`, body],
      { label: "Answer in the admin console", url: appUrl(`/admin/support/${ticket.id}`) },
      "Reply in the admin console so the answer is saved with the request.",
      isNew ? { label: "New support request", tone: "warn" } : { label: "Customer replied", tone: "warn" },
    ),
    user.email,
  );
}

export async function createTicket(
  user: { id: string; name: string; email: string },
  businessId: string | null,
  input: { subject: string; category: string; body: string },
): Promise<SupportTicket> {
  const subject = input.subject.replace(/\s+/g, " ").trim();
  if (subject.length < 3) throw new SupportError("Please add a short subject.");
  if (subject.length > 140) throw new SupportError("Please keep the subject under 140 characters.");
  const category = SUPPORT_CATEGORIES.some((c) => c.id === input.category) ? input.category : "question";
  const body = cleanBody(input.body);
  const ticket = await db.transaction(async (tx) => {
    const [t] = await tx.insert(supportTickets).values({ userId: user.id, businessId, subject, category }).returning();
    await tx.insert(supportMessages).values({ ticketId: t.id, author: "user", authorUserId: user.id, body });
    return t;
  });
  await recordEventSafe({
    key: "support.ticket_opened",
    category: "customer",
    businessId,
    actor: { type: "user", id: user.id },
    target: { type: "support_ticket", id: ticket.id },
    channel: "web",
    result: "ok",
    metadata: { category },
  });
  await announceToTeam(ticket, user, body, true);
  await mail(
    user.email,
    `We got your message: ${ticketLabel(ticket)}`,
    letter(
      "Thanks, we got your message",
      [
        `Your request #${ticket.number} is with the CalBuz team. We usually answer within one working day, and we'll email you when we do.`,
        `You wrote:\n${body}`,
      ],
      { label: "View your request", url: appUrl(`/app/support/${ticket.id}`) },
      "You can add more details from the link above at any time.",
      { label: `Request #${ticket.number} received`, tone: "good" },
    ),
    helloAddress(),
  );
  return ticket;
}

export async function listTicketsForUser(userId: string) {
  return db.select().from(supportTickets).where(eq(supportTickets.userId, userId)).orderBy(desc(supportTickets.lastMessageAt)).limit(100);
}

async function loadTicket(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const ticket = await db.query.supportTickets.findFirst({ where: eq(supportTickets.id, id) });
  if (!ticket) return null;
  const [messages, user, business] = await Promise.all([
    db.select().from(supportMessages).where(eq(supportMessages.ticketId, id)).orderBy(asc(supportMessages.createdAt)),
    db.query.users.findFirst({ where: eq(users.id, ticket.userId) }),
    ticket.businessId ? db.query.businesses.findFirst({ where: eq(businesses.id, ticket.businessId) }) : Promise.resolve(undefined),
  ]);
  if (!user) return null;
  return { ticket, messages, user: { id: user.id, name: user.name, email: user.email }, business: business ? { id: business.id, name: business.name, slug: business.slug, plan: business.plan } : null };
}
export type TicketData = NonNullable<Awaited<ReturnType<typeof loadTicket>>>;

export async function getTicketForUser(userId: string, id: string) {
  const data = await loadTicket(id);
  return data && data.ticket.userId === userId ? data : null;
}

export const getTicketForStaff = loadTicket;

export async function replyAsUser(userId: string, id: string, bodyRaw: string) {
  const data = await getTicketForUser(userId, id);
  if (!data) throw new SupportError("That request is gone.");
  const body = cleanBody(bodyRaw);
  await db.insert(supportMessages).values({ ticketId: id, author: "user", authorUserId: userId, body });
  await db.update(supportTickets).set({ status: "open", lastMessageAt: new Date() }).where(eq(supportTickets.id, id));
  await announceToTeam(data.ticket, data.user, body, false);
}

export async function replyAsStaff(staffUserId: string, id: string, bodyRaw: string, close: boolean) {
  const data = await loadTicket(id);
  if (!data) throw new SupportError("That request is gone.");
  const body = cleanBody(bodyRaw);
  await db.insert(supportMessages).values({ ticketId: id, author: "staff", authorUserId: staffUserId, body });
  await db
    .update(supportTickets)
    .set({ status: close ? "closed" : "answered", lastMessageAt: new Date() })
    .where(eq(supportTickets.id, id));
  await recordEventSafe({
    key: "support.replied",
    category: "staff",
    businessId: data.ticket.businessId,
    actor: { type: "staff", id: staffUserId },
    target: { type: "support_ticket", id },
    channel: "web",
    result: "ok",
    metadata: { closed: close },
  });
  const url = appUrl(`/app/support/${id}`);
  await mail(
    data.user.email,
    `Re: ${ticketLabel(data.ticket)}`,
    letter(
      "The CalBuz team replied",
      [body],
      { label: "Reply in CalBuz", url },
      `About your request #${data.ticket.number}. Replying in CalBuz keeps the whole conversation in one place.`,
      { label: close ? "Request solved" : "New reply", tone: close ? "good" : "info" },
    ),
    helloAddress(),
  );
  if (data.ticket.businessId) {
    await notify({
      businessId: data.ticket.businessId,
      kind: "support.reply",
      title: "The CalBuz team replied",
      body: data.ticket.subject,
      href: `/app/support/${id}`,
    });
  }
}

export async function setTicketStatus(id: string, status: "open" | "closed", owner?: string) {
  await db
    .update(supportTickets)
    .set({ status })
    .where(owner ? and(eq(supportTickets.id, id), eq(supportTickets.userId, owner)) : eq(supportTickets.id, id));
}

export async function listTicketsForStaff(filter: "open" | "answered" | "closed" | "all") {
  return db
    .select({
      ticket: supportTickets,
      userName: users.name,
      userEmail: users.email,
      business: businesses.name,
      messages: sql<number>`(select count(*) from ${supportMessages} m where m.ticket_id = ${supportTickets.id})`.mapWith(Number),
    })
    .from(supportTickets)
    .innerJoin(users, eq(users.id, supportTickets.userId))
    .leftJoin(businesses, eq(businesses.id, supportTickets.businessId))
    .where(filter === "all" ? undefined : eq(supportTickets.status, filter))
    .orderBy(filter === "open" ? asc(supportTickets.lastMessageAt) : desc(supportTickets.lastMessageAt))
    .limit(200);
}

export async function openTicketCount(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(supportTickets).where(eq(supportTickets.status, "open"));
  return r?.n ?? 0;
}
