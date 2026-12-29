"use server";

import { after } from "next/server";
import { z } from "zod";
import { durationChoices } from "@/lib/booking-options";
import { extrasOf, pickExtras } from "@/lib/extras";
import { isTimeZone } from "@/lib/countries";
import { examplePhone, normalizePhone } from "@/lib/phone";
import { dateKeyInZone, isDateKey } from "@/lib/time";
import { DAY_PART_IDS, wishLabel } from "@/lib/waitlist";
import { db } from "@/db";
import { staffForService } from "@/server/availability";
import { offeredLanguage, pageWords } from "@/server/page-language";
import { resolveBookingTarget } from "@/server/public";
import { visitorKey } from "@/server/visitor";
import { afterJoin, joinWaitlist } from "@/server/waitlist";

export type WaitlistState =
  | { error: string; open?: undefined; joined?: undefined }
  /** Times that suit them and are open now, for the days in `asked`. */
  | { open: string[]; asked: string; error?: undefined; joined?: undefined }
  | { joined: { email: string; what: string; already: boolean }; error?: undefined; open?: undefined }
  | undefined;

const day = z.string().refine(isDateKey, "Please choose your days.");
const schema = z.object({
  business: z.string().max(60),
  service: z.string().max(80),
  member: z.string().max(64).optional(),
  staffId: z.union([z.literal(""), z.uuid()]).optional(),
  durationMinutes: z.coerce.number().int().min(5).max(720).optional(),
  extras: z.string().max(400).optional(),
  /** One class that's full, instead of days. */
  start: z.union([z.literal(""), z.iso.datetime()]).optional(),
  from: day.optional(),
  to: day.optional(),
  part: z.enum(DAY_PART_IDS).default("any"),
  timezone: z.string().refine(isTimeZone, "Please pick a time zone."),
  name: z.string().trim().min(2, "Please enter your name.").max(80),
  email: z.email("Please check your email address.").max(200),
  phone: z.string().trim().max(40).optional(),
  anyway: z.literal("1").optional(),
  language: z.string().max(10).optional(),
});

/** "Tell me when a time opens", from a service's booking page. */
export async function askForTime(_: WaitlistState, fd: FormData): Promise<WaitlistState> {
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const target = await resolveBookingTarget({ business: d.business, service: d.service, member: d.member });
  if (!target) return { error: "This service is no longer available." };
  const { business, service, member } = target;
  const phone = d.phone ? normalizePhone(d.phone, business.country) : null;
  if (d.phone && !phone) {
    const ex = examplePhone(business.country);
    return { error: ex ? `Please enter a valid mobile number, like ${ex}, or leave it empty.` : "Please enter a valid mobile number, or leave it empty." };
  }
  const people = d.staffId ? await staffForService(db, business, service.id) : [];
  if (d.staffId && !people.some((p) => p.id === d.staffId)) return { error: "This person no longer offers this service." };
  if (!pickExtras(extrasOf(service, business), d.extras)) return { error: "One of the extras isn’t offered any more. Please go back and choose again." };
  const startAt = d.start ? new Date(d.start) : null;
  const from = startAt ? dateKeyInZone(startAt, d.timezone) : d.from;
  if (!from) return { error: "Please choose your days." };

  const language = offeredLanguage(business, d.language);
  const result = await joinWaitlist(business, service, {
    fromDate: from,
    toDate: startAt ? from : (d.to ?? from),
    partOfDay: startAt ? "any" : d.part,
    timezone: d.timezone,
    startAt,
    staffId: d.staffId || null,
    durationMinutes: d.durationMinutes && d.durationMinutes !== service.durationMinutes && durationChoices(service, business).includes(d.durationMinutes) ? d.durationMinutes : null,
    extras: d.extras || null,
    name: member?.name ?? d.name,
    email: (member?.email ?? d.email).toLowerCase(),
    phone,
    member: member ?? null,
    anyway: d.anyway === "1",
    visitor: await visitorKey(),
    language: d.language ? language : null,
  });
  if (!result.ok) return "open" in result ? { open: result.open, asked: [d.from, d.to, d.part].join() } : { error: result.error };
  if (!result.already) after(() => afterJoin(result.entry.id));
  return { joined: { email: result.entry.email, what: wishLabel(result.entry, pageWords(language)), already: result.already } };
}
