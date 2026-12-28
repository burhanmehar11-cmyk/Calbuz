"use server";

import { eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { cleanGiftMessage, cleanGiftName, hasWebAddress, readGiftAmount, readGiftSettings } from "@/lib/gift-cards";
import { dateKeyInZone, isDateKey } from "@/lib/time";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import * as gifts from "@/server/gift-cards";
import { screenIdentity } from "@/server/workspace-safety";

export type GiftFormState = { error?: string; ok?: string } | undefined;

const PRO = { error: "Selling gift cards comes with Pro." };
const GONE = { error: "This card wasn’t found." };
const isId = (id: string) => z.uuid().safeParse(id).success;
const isEmail = (email: string) => z.email().max(200).safeParse(email).success;

const turned = (businessId: string, userId: string, on: boolean) =>
  recordEventSafe({
    key: on ? "gift_cards.turned_on" : "gift_cards.turned_off", category: "billing", businessId,
    actor: { type: "user", id: userId }, channel: "web", result: "ok",
  });

/** Saves what's on sale. The first time, and after a stop, this puts gift cards on the booking page. */
export async function saveGiftSettings(_: GiftFormState, fd: FormData): Promise<GiftFormState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return PRO;
  const settings = readGiftSettings(fd, business.currency);
  if ("error" in settings) return settings;
  if (settings.note) {
    const unsafe = await screenIdentity(business, "description", settings.note);
    if (unsafe) return { error: unsafe.error };
  }
  const starting = !business.giftCards?.selling;
  await db.update(businesses).set({ giftCards: { ...settings, selling: true } }).where(eq(businesses.id, business.id));
  if (starting) await turned(business.id, user.id, true);
  refresh();
  return { ok: starting ? "Your gift cards are on your booking page now." : "Saved." };
}

/** Takes gift cards off the booking page. Those already sold keep working. */
export async function stopSelling() {
  const { user, business } = await requireBusiness();
  if (!business.giftCards?.selling) return;
  await db.update(businesses).set({ giftCards: sql`${businesses.giftCards} || '{"selling": false}'` }).where(eq(businesses.id, business.id));
  await turned(business.id, user.id, false);
  refresh();
}

/* ---------- Orders ---------- */

export async function paymentReceived(id: string) {
  const { user, business } = await requireBusiness();
  if (isId(id)) await gifts.confirmGiftPayment(business, user.id, id);
  refresh();
}

export async function paymentMissing(id: string) {
  const { user, business } = await requireBusiness();
  if (isId(id)) await gifts.giftPaymentMissing(business, user.id, id);
  refresh();
}

export async function removeOrder(id: string) {
  const { user, business } = await requireBusiness();
  if (isId(id)) await gifts.removeGiftOrder(business, user.id, id);
  refresh();
}

/* ---------- Cards ---------- */

/** An end date as picked: null for none, or an error. */
function readEnd(raw: FormDataEntryValue | null, timezone: string): { endsOn: string | null } | { error: string } {
  const day = String(raw ?? "");
  if (!day) return { endsOn: null };
  if (!isDateKey(day) || day > "9999-12-31") return { error: "Please pick a date." };
  return day < dateKeyInZone(new Date(), timezone) ? { error: "That day is over. Please pick a later one." } : { endsOn: day };
}

export async function makeCard(_: GiftFormState, fd: FormData): Promise<GiftFormState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return PRO;
  const amountMinor = readGiftAmount(fd.get("amount"), business.currency);
  if (!amountMinor) return { error: "Please enter an amount, like 50." };
  const end = readEnd(fd.get("endsOn"), business.timezone);
  if ("error" in end) return end;
  const recipientEmail = String(fd.get("email") ?? "").trim().toLowerCase() || null;
  if (recipientEmail && !isEmail(recipientEmail)) return { error: "Please check the email address." };
  const recipientName = cleanGiftName(fd.get("name")) || null;
  const message = cleanGiftMessage(fd.get("message")) || null;
  if ([recipientName, message].some((t) => t && hasWebAddress(t))) return { error: "Please leave web addresses out of the name and the message." };
  const unsafe = await screenIdentity(business, "description", recipientName ?? "", message ?? "");
  if (unsafe) return { error: unsafe.error };
  const made = await gifts.makeGiftCard(business, user.id, { amountMinor, recipientName, recipientEmail, message, endsOn: end.endsOn });
  if ("error" in made) return { error: made.error };
  refresh();
  return { ok: recipientEmail ? `Made, and on its way to ${recipientEmail}.` : `Made. Its code is ${made.card.code}. Copy its link below, or open and print it.` };
}

export async function emailCard(id: string, _: GiftFormState, fd: FormData): Promise<GiftFormState> {
  const { user, business } = await requireBusiness();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!isId(id)) return GONE;
  if (!isEmail(email)) return { error: "Please check the email address." };
  const result = await gifts.emailGiftCard(business, user.id, id, email);
  refresh();
  return result;
}

export async function changeBalance(id: string, _: GiftFormState, fd: FormData): Promise<GiftFormState> {
  const { user, business } = await requireBusiness();
  if (!isId(id)) return GONE;
  const result = await gifts.changeGiftBalance(business, user.id, id, String(fd.get("amount") ?? ""), fd.get("way") === "off", cleanGiftName(fd.get("note")) || null);
  refresh();
  return result;
}

export async function changeEnd(id: string, _: GiftFormState, fd: FormData): Promise<GiftFormState> {
  const { user, business } = await requireBusiness();
  if (!isId(id)) return GONE;
  const end = readEnd(fd.get("endsOn"), business.timezone);
  if ("error" in end) return end;
  const result = await gifts.setGiftEnd(business, user.id, id, end.endsOn);
  refresh();
  return result;
}

export async function stopCard(id: string) {
  const { user, business } = await requireBusiness();
  if (isId(id)) await gifts.voidGiftCard(business, user.id, id);
  refresh();
}
