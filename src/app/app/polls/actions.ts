"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db } from "@/db";
import { services } from "@/db/schema";
import { canOffer } from "@/lib/access";
import { isDateKey, parseTimeToMinutes, zonedToUtc } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { BookingError } from "@/server/bookings";
import { bookPoll, createPoll, MAX_POLL_OPTIONS, setPollClosed } from "@/server/polls";

type State = { error?: string; ok?: string } | undefined;

export async function createPollAction(_: State, fd: FormData): Promise<State> {
  const { business } = await requireBusiness();
  const title = String(fd.get("title") ?? "").trim().slice(0, 120);
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000) || null;
  const serviceId = String(fd.get("serviceId") ?? "");
  if (!title) return { error: "Give the poll a title." };
  const service = await db.query.services.findFirst({ where: and(eq(services.id, serviceId), eq(services.businessId, business.id)) });
  if (!service || service.kind === "package" || !canOffer(business, service)) return { error: "Choose a service for the meeting." };
  const dates = fd.getAll("date").map(String);
  const times = fd.getAll("time").map(String);
  const now = Date.now();
  const starts = new Map<number, Date>();
  for (let i = 0; i < dates.length; i++) {
    if (!dates[i] && !times[i]) continue;
    const minute = parseTimeToMinutes(times[i] ?? "");
    if (!isDateKey(dates[i]) || minute === null) return { error: "Give each time a date and a start time." };
    const start = zonedToUtc(dates[i], minute, business.timezone);
    if (start.getTime() <= now) return { error: "Poll times must be in the future." };
    starts.set(start.getTime(), start);
  }
  if (starts.size < 2) return { error: "Offer at least two different times." };
  if (starts.size > MAX_POLL_OPTIONS) return { error: `Up to ${MAX_POLL_OPTIONS} times.` };
  const poll = await createPoll(business, { serviceId: service.id, title, note, starts: [...starts.values()] });
  redirect(`/app/polls/${poll.id}?new=1`);
}

export async function bookPollAction(pollId: string, optionId: string): Promise<State> {
  const { business } = await requireBusiness();
  try {
    const n = await bookPoll(business.id, pollId, optionId);
    refresh();
    return { ok: n ? `Booked for ${n} ${n === 1 ? "person" : "people"}. Everyone gets a confirmation email.` : "Time chosen. No one had said yes yet." };
  } catch (err) {
    if (err instanceof BookingError) return { error: err.message };
    throw err;
  }
}

export async function closePollAction(pollId: string, closed: boolean) {
  const { business } = await requireBusiness();
  await setPollClosed(business.id, pollId, closed);
  refresh();
}
