"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { deviceName } from "@/lib/device";
import { getCurrentSession } from "@/server/auth";
import { logOutDevice, logOutElsewhere, pushPublicKey, pushToDevice, removeDevice, saveDevice } from "@/server/push";

async function here() {
  const signedIn = await getCurrentSession();
  if (!signedIn) redirect("/login");
  return { id: signedIn.session.id, userId: signedIn.user.id };
}

const device = z.object({
  endpoint: z.string().max(1000),
  p256dh: z.string().max(200),
  auth: z.string().max(100),
  /** The key the browser signed up with. */
  key: z.string().max(200),
  touch: z.number().int().min(0).max(100),
});

export type Connected = { ok: true } | { signUp: string } | { error: string };

/**
 * Saves where to send this device's notifications. Answers with our key when the browser has to sign up
 * (again) with it first. `first`: the owner just turned them on, so send one to show it works.
 */
export async function connectDevice(input: unknown, first: boolean): Promise<Connected> {
  const session = await here();
  const key = await pushPublicKey();
  if (!key) return { error: "Notifications aren’t available yet." };
  const parsed = device.safeParse(input);
  if (!parsed.success || parsed.data.key !== key) return { signUp: key };
  const { endpoint, p256dh, auth, touch } = parsed.data;
  const name = deviceName((await headers()).get("user-agent") ?? "", touch);
  if (!(await saveDevice(session, { endpoint, p256dh, auth, name })))
    return { error: "This browser’s notifications don’t work with CalBuz. Try Chrome, Edge, Firefox or Safari." };
  if (first) {
    refresh();
    const sent = await pushToDevice(session, { title: "Notifications are on", body: "We’ll tell you here when a client books, moves or cancels." });
    if (sent !== "sent") return { error: "Notifications are on, but the first one didn’t go through. Send a test in a minute to check." };
  }
  return { ok: true };
}

export async function disconnectDevice(): Promise<void> {
  await removeDevice(await here());
  refresh();
}

export async function testDevice(): Promise<{ error?: string }> {
  const sent = await pushToDevice(await here(), { title: "It works", body: "This is how CalBuz tells you about new bookings." });
  refresh();
  if (sent === "sent") return {};
  return { error: sent === "gone" ? "This device no longer takes notifications from CalBuz. Turn them off and on again." : "That didn’t go through. Please try again in a minute." };
}

/** Logs out another device that gets notifications. */
export async function logOutOther(id: string): Promise<void> {
  const session = await here();
  if (z.uuid().safeParse(id).success) await logOutDevice(session, id);
  refresh();
}

export async function logOutTheRest(): Promise<void> {
  await logOutElsewhere(await here());
  refresh();
}
