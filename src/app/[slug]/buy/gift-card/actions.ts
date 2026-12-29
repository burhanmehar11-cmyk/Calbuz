"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { SCRIPTED } from "@/lib/after-booking";
import { cleanGiftMessage, cleanGiftName, hasWebAddress, readGiftAmount } from "@/lib/gift-cards";
import { orderGiftCard } from "@/server/gift-cards";
import { offeredLanguage } from "@/server/page-language";
import { getBusinessBySlug } from "@/server/public";
import { visitorKey } from "@/server/visitor";

/** `to`: the order's own page, which says how to pay. */
export type OrderState = { error?: string; to?: string } | undefined;

const email = z.email().max(200);

export async function orderCard(_: OrderState, fd: FormData): Promise<OrderState> {
  const text = (name: string) => String(fd.get(name) ?? "");
  const business = await getBusinessBySlug(text("business"));
  if (!business) return { error: "This page isn’t available any more." };
  // Bots fill every field; people never see this one.
  if (text("website")) return { error: "Please try again." };

  const picked = text("amount");
  const amountMinor = picked === "other" ? readGiftAmount(text("other"), business.currency) : Number(picked);
  if (!amountMinor || !Number.isInteger(amountMinor)) return { error: "Please enter an amount, like 50." };
  const buyerName = cleanGiftName(text("buyerName"));
  if (buyerName.length < 2) return { error: "Please enter your name." };
  const buyerEmail = text("buyerEmail").trim().toLowerCase();
  if (!email.safeParse(buyerEmail).success) return { error: "Please check your email address." };
  const recipientName = cleanGiftName(text("recipientName")) || null;
  const theirs = text("recipientEmail").trim().toLowerCase();
  if (theirs && !email.safeParse(theirs).success) return { error: "Please check their email address, or leave it empty." };
  const message = cleanGiftMessage(text("message")) || null;
  if ([buyerName, recipientName, message].some((t) => t && hasWebAddress(t))) return { error: "Please leave web addresses out of the names and the message." };

  const order = await orderGiftCard(business, {
    amountMinor, buyerName, buyerEmail, recipientName, message,
    // For themselves: they get the card as its buyer.
    recipientEmail: theirs && theirs !== buyerEmail ? theirs : null,
    language: fd.has("language") ? offeredLanguage(business, text("language")) : null,
    visitor: await visitorKey(),
  });
  if ("error" in order) return { error: order.error };
  const to = `/g/${order.card.token}`;
  // The form opens it as a new document: it's a private page. See booking-tags.tsx.
  if (!fd.has(SCRIPTED)) redirect(to);
  return { to };
}
