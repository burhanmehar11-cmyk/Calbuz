"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { BookingError } from "@/server/bookings";
import { castVote, type Answer } from "@/server/polls";

const voter = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(100),
  email: z.string().trim().toLowerCase().email("Please enter a valid email."),
});

export async function vote(token: string, _: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const parsed = voter.safeParse({ name: fd.get("name"), email: fd.get("email") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const answers: Record<string, Answer> = {};
  for (const [key, value] of fd.entries()) {
    if (key.startsWith("o:") && (value === "yes" || value === "maybe")) answers[key.slice(2)] = value;
  }
  if (!Object.keys(answers).length) return { error: "Mark at least one time that works for you." };
  try {
    await castVote(token, { ...parsed.data, answers });
  } catch (err) {
    if (err instanceof BookingError) return { error: err.message };
    throw err;
  }
  refresh();
  return { ok: "Thanks! Your answers are saved. You’ll get an email with a booking once the time is chosen." };
}
