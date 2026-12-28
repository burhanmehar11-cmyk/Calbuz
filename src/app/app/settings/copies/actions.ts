"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { Business } from "@/db/schema";
import { hasPro, hasTeam } from "@/lib/access";
import type { CopyScope } from "@/lib/booking-copies";
import { requireBusiness } from "@/server/auth";
import { addCopy, askAgain, removeCopy, scopeNames, setCopyScope } from "@/server/copies";

export type CopyState = { error?: string; ok?: string } | undefined;

const isId = (id: string) => z.uuid().safeParse(id).success;
const needsPro = { error: "Copies for colleagues come with Pro." };

async function readScope(business: Business, fd: FormData): Promise<CopyScope | { error: string }> {
  if (fd.get("which") !== "some") return { serviceIds: null, staffIds: null };
  const { services, staff } = await scopeNames(business.id);
  const picked = (field: string, from: { id: string }[]) => {
    const ids = new Set(fd.getAll(field).map(String));
    const own = from.filter((x) => ids.has(x.id)).map((x) => x.id);
    return own.length ? own : null;
  };
  const scope = { serviceIds: picked("services", services), staffIds: hasTeam(business) ? picked("people", staff) : null };
  return scope.serviceIds || scope.staffIds ? scope : { error: `Choose at least one service${hasTeam(business) && staff.length > 1 ? " or person" : ""}, or all bookings.` };
}

export async function addColleague(_: CopyState, fd: FormData): Promise<CopyState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return needsPro;
  const email = z.email().max(200).safeParse(String(fd.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: "Enter your colleague’s email address." };
  const scope = await readScope(business, fd);
  if ("error" in scope) return scope;
  const result = await addCopy(business, user, email.data, scope);
  refresh();
  return result;
}

export async function changeBookings(id: string, _: CopyState, fd: FormData): Promise<CopyState> {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return needsPro;
  if (!isId(id)) return;
  const scope = await readScope(business, fd);
  if ("error" in scope) return scope;
  await setCopyScope(business.id, id, scope);
  refresh();
  return { ok: "Saved." };
}

export async function askColleagueAgain(id: string): Promise<CopyState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return needsPro;
  if (!isId(id)) return;
  const result = await askAgain(business, user, id);
  refresh();
  return result;
}

export async function removeColleague(id: string) {
  const { business } = await requireBusiness();
  if (!isId(id)) return;
  await removeCopy(business.id, id);
  refresh();
}
