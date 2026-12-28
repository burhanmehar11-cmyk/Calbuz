"use server";

import { refresh } from "next/cache";
import { answerCopy } from "@/server/copies";

export async function answer(token: string, yes: boolean) {
  if (typeof token !== "string") return;
  await answerCopy(token, yes === true);
  refresh();
}
