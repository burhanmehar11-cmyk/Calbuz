"use server";

import { and, count, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { rooms, serviceRooms, services } from "@/db/schema";
import { hasTeam } from "@/lib/access";
import { cleanRoom, MAX_ROOMS, readNeeds } from "@/lib/rooms";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { checkWaitlistSafe } from "@/server/waitlist";

export type RoomState = { error?: string; ok?: string } | undefined;

/** Adds a room (id null) or changes one, with the services that need it. */
export async function saveRoom(id: string | null, _: RoomState, fd: FormData): Promise<RoomState> {
  const { user, business } = await requireBusiness();
  if (!hasTeam(business)) return { error: "Rooms and equipment come with Team." };
  if (id !== null && !z.uuid().safeParse(id).success) return;
  const room = cleanRoom({ name: fd.get("name"), quantity: fd.get("quantity") });
  if ("error" in room) return room;
  const own = await db.select({ id: services.id, name: services.name }).from(services).where(eq(services.businessId, business.id));
  const { needs, wrong } = readNeeds(own.map((s) => ({ ...s, max: room.quantity })), fd);
  if (wrong) return { error: `“${wrong.name}” can’t need more than the ${room.quantity} you have.` };
  if (id === null) {
    const [{ n }] = await db.select({ n: count() }).from(rooms).where(eq(rooms.businessId, business.id));
    if (n >= MAX_ROOMS) return { error: `You can add up to ${MAX_ROOMS}.` };
  }
  const saved = await db.transaction(async (tx) => {
    const [row] = id
      ? await tx.update(rooms).set(room).where(and(eq(rooms.id, id), eq(rooms.businessId, business.id))).returning({ id: rooms.id })
      : await tx.insert(rooms).values({ businessId: business.id, ...room }).returning({ id: rooms.id });
    if (!row) return null;
    await tx.delete(serviceRooms).where(eq(serviceRooms.roomId, row.id));
    if (needs.length) await tx.insert(serviceRooms).values(needs.map((n) => ({ roomId: row.id, serviceId: n.id, needed: n.needed })));
    return row;
  });
  if (!saved) return { error: "This one was removed." };
  await recordEventSafe({
    key: "room.saved", category: "customer", businessId: business.id, actor: { type: "user", id: user.id }, target: { type: "room", id: saved.id },
    channel: "web", result: "ok", metadata: { quantity: room.quantity, services: needs.length, added: id === null },
  });
  after(() => checkWaitlistSafe(business.id));
  refresh();
  return { ok: id ? "Saved." : `${room.name} is added.` };
}

export async function removeRoom(id: string) {
  const { user, business } = await requireBusiness();
  if (!z.uuid().safeParse(id).success) return;
  const gone = await db.delete(rooms).where(and(eq(rooms.id, id), eq(rooms.businessId, business.id))).returning({ id: rooms.id });
  if (gone.length) {
    await recordEventSafe({
      key: "room.removed", category: "customer", businessId: business.id, actor: { type: "user", id: user.id }, target: { type: "room", id },
      channel: "web", result: "ok",
    });
    after(() => checkWaitlistSafe(business.id));
  }
  refresh();
}
