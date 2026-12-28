import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { businesses, pollOptions, pollVotes, polls, services, type Business } from "@/db/schema";
import { effectiveBusiness } from "@/lib/access";
import { randomToken } from "@/lib/password";
import { afterBookingSaved } from "./booking-hooks";
import { notify } from "./notifications";
import { BookingError, bookPollTime, recordBookingEvent } from "./bookings";

export const MAX_POLL_OPTIONS = 12;
export type Answer = "yes" | "maybe";

export async function listPolls(businessId: string) {
  const rows = await db
    .select({ poll: polls, service: services.name })
    .from(polls)
    .innerJoin(services, eq(services.id, polls.serviceId))
    .where(eq(polls.businessId, businessId))
    .orderBy(desc(polls.createdAt))
    .limit(100);
  const ids = rows.map((r) => r.poll.id);
  const votes = ids.length ? await db.select({ pollId: pollVotes.pollId }).from(pollVotes).where(inArray(pollVotes.pollId, ids)) : [];
  return rows.map((r) => ({ ...r, votes: votes.filter((v) => v.pollId === r.poll.id).length }));
}

async function loadPoll(where: ReturnType<typeof eq>) {
  const poll = await db.query.polls.findFirst({ where });
  if (!poll) return null;
  const [business, service, options, votes] = await Promise.all([
    db.query.businesses.findFirst({ where: eq(businesses.id, poll.businessId) }),
    db.query.services.findFirst({ where: eq(services.id, poll.serviceId) }),
    db.select().from(pollOptions).where(eq(pollOptions.pollId, poll.id)).orderBy(asc(pollOptions.startAt)),
    db.select().from(pollVotes).where(eq(pollVotes.pollId, poll.id)).orderBy(asc(pollVotes.updatedAt)),
  ]);
  if (!business || business.suspendedAt || !service) return null;
  return { poll, business: effectiveBusiness(business), service, options, votes };
}

export const getPollByToken = cache((token: string) => loadPoll(eq(polls.token, token)));

export async function getOwnedPoll(businessId: string, id: string) {
  const data = await loadPoll(eq(polls.id, id));
  return data && data.business.id === businessId ? data : null;
}

export type PollData = NonNullable<Awaited<ReturnType<typeof loadPoll>>>;

/** Votes per option, best first: yes counts most, "if needed" breaks ties. */
export function tally(data: Pick<PollData, "options" | "votes">) {
  return data.options.map((o) => {
    const yes = data.votes.filter((v) => v.answers[o.id] === "yes");
    const maybe = data.votes.filter((v) => v.answers[o.id] === "maybe");
    return { option: o, yes, maybe };
  });
}

export function bestOptionId(data: Pick<PollData, "options" | "votes">): string | null {
  let best: { id: string; score: number } | null = null;
  for (const t of tally(data)) {
    const score = t.yes.length * 2 + t.maybe.length;
    if (score > 0 && (!best || score > best.score)) best = { id: t.option.id, score };
  }
  return best?.id ?? null;
}

export async function createPoll(business: Business, args: { serviceId: string; title: string; note: string | null; starts: Date[] }) {
  return db.transaction(async (tx) => {
    const [poll] = await tx
      .insert(polls)
      .values({ businessId: business.id, serviceId: args.serviceId, title: args.title, note: args.note, token: randomToken(18) })
      .returning();
    await tx.insert(pollOptions).values(args.starts.map((startAt) => ({ pollId: poll.id, startAt })));
    return poll;
  });
}

/** Saves a person's answers; the same email again replaces them. */
export async function castVote(token: string, v: { name: string; email: string; answers: Record<string, Answer> }) {
  const data = await getPollByToken(token);
  if (!data) throw new BookingError("not_found", "This poll is no longer available.");
  if (data.poll.status !== "open") throw new BookingError("invalid", "Voting has closed for this poll.");
  const valid = new Set(data.options.map((o) => o.id));
  const answers = Object.fromEntries(Object.entries(v.answers).filter(([id, a]) => valid.has(id) && (a === "yes" || a === "maybe")));
  await db
    .insert(pollVotes)
    .values({ pollId: data.poll.id, name: v.name, email: v.email, answers })
    .onConflictDoUpdate({ target: [pollVotes.pollId, pollVotes.email], set: { name: v.name, answers, updatedAt: new Date() } });
  await notify({
    businessId: data.poll.businessId,
    kind: "poll.vote",
    title: `${v.name} voted on your poll`,
    body: data.poll.title,
    href: `/app/polls/${data.poll.id}`,
  });
  return data;
}

/** The owner books one of the times: a booking for everyone who can make it. */
export async function bookPoll(businessId: string, pollId: string, optionId: string) {
  const data = await getOwnedPoll(businessId, pollId);
  if (!data) throw new BookingError("not_found", "Poll not found.");
  if (data.poll.status !== "open") throw new BookingError("invalid", "This poll is already decided.");
  const option = data.options.find((o) => o.id === optionId);
  if (!option) throw new BookingError("invalid", "Choose one of the poll's times.");
  if (option.startAt <= new Date()) throw new BookingError("invalid", "That time has passed. Choose a later one.");
  const people = data.votes
    .filter((v) => v.answers[option.id])
    .map((v) => ({ voteId: v.id, name: v.name, email: v.email }));
  // Claim the poll first so two clicks can't book it twice.
  const [claimed] = await db
    .update(polls)
    .set({ status: "booked", chosenStart: option.startAt })
    .where(and(eq(polls.id, pollId), eq(polls.status, "open")))
    .returning({ id: polls.id });
  if (!claimed) throw new BookingError("invalid", "This poll is already decided.");
  let made: Awaited<ReturnType<typeof bookPollTime>>;
  try {
    made = people.length ? await bookPollTime({ business: data.business, service: data.service, start: option.startAt, people }) : [];
  } catch (err) {
    await db.update(polls).set({ status: "open", chosenStart: null }).where(eq(polls.id, pollId));
    throw err;
  }
  for (const m of made) {
    await db.update(pollVotes).set({ bookingId: m.booking.id }).where(eq(pollVotes.id, m.voteId));
    await recordBookingEvent(m.booking, "booking.created", { type: "user", id: businessId }, { from_poll: pollId });
  }
  // One at a time, so everyone shares the first booking's video link.
  after(async () => {
    for (const m of made) await afterBookingSaved(m.booking.id);
  });
  return made.length;
}

export async function setPollClosed(businessId: string, pollId: string, closed: boolean) {
  await db
    .update(polls)
    .set({ status: closed ? "closed" : "open" })
    .where(and(eq(polls.id, pollId), eq(polls.businessId, businessId), inArray(polls.status, closed ? ["open"] : ["closed"])));
}
