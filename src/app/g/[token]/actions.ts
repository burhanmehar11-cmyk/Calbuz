"use server";

import { refresh } from "next/cache";
import { cleanGiftName } from "@/lib/gift-cards";
import { sayPaid } from "@/server/gift-cards";

/** "I've paid", on the page of an order. */
export async function cardPaid(token: string, _: { error?: string } | undefined, fd: FormData): Promise<{ error?: string } | undefined> {
  if (typeof token !== "string") return;
  const said = await sayPaid(token, cleanGiftName(fd.get("reference")) || null);
  refresh();
  return said;
}
