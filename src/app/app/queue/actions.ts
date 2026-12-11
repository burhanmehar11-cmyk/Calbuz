"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireBusiness } from "@/server/auth";
import { afterLineChange, scheduleFollowUp } from "@/server/message-jobs";
import { applyDeskAction, QueueError, type DeskAction } from "@/server/queue";

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("call_next"), key: z.string().min(1).max(64) }),
  z.object({ type: z.enum(["call", "finish", "no_show", "return"]), bookingId: z.uuid() }),
  z.object({ type: z.literal("delay"), key: z.string().min(1).max(64), minutes: z.number().int().min(1).max(60) }),
  z.object({ type: z.literal("clear_delay"), key: z.string().min(1).max(64) }),
]);

/** One desk button: call, finish, no-show, return, or the doctor's delay. */
export async function deskAction(input: DeskAction): Promise<{ error?: string }> {
  const { business } = await requireBusiness();
  if (!business.clinicQueueEnabled) return { error: "Turn on the clinic queue in Settings first." };
  const parsed = actionSchema.safeParse(input);
  if (!parsed.success) return { error: "That action isn't valid." };
  try {
    const result = await applyDeskAction(business, parsed.data as DeskAction);
    after(async () => {
      if (result.completed) await scheduleFollowUp(result.completed);
      await afterLineChange({ businessId: business.id, staffId: result.key === "business" ? null : result.key, queueDate: result.date });
    });
  } catch (err) {
    if (err instanceof QueueError) return { error: err.message };
    throw err;
  }
  refresh();
  return {};
}
