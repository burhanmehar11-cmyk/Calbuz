import "server-only";
import { and, asc, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import type { DbLike as Db } from "@/db/create";
import { bookings, clients, rooms, serviceRooms, services, staff, type Business } from "@/db/schema";
import { addDaysToKey, zonedToUtc } from "@/lib/time";

/** Rooms and equipment (Team): what services need, and when it's in use. */

/** What one service needs, with how many every service takes of the same things. */
export async function roomNeeds(conn: Db, serviceId: string) {
  const own = await conn
    .select({ id: rooms.id, name: rooms.name, quantity: rooms.quantity, needed: serviceRooms.needed })
    .from(serviceRooms)
    .innerJoin(rooms, eq(rooms.id, serviceRooms.roomId))
    .where(eq(serviceRooms.serviceId, serviceId));
  if (!own.length) return [];
  const all = await conn.select().from(serviceRooms).where(inArray(serviceRooms.roomId, own.map((r) => r.id)));
  return own.map((r) => ({ ...r, takes: new Map(all.filter((x) => x.roomId === r.id).map((x) => [x.serviceId, x.needed])) }));
}

export const ownRooms = (businessId: string) =>
  db.select({ id: rooms.id, name: rooms.name, quantity: rooms.quantity }).from(rooms).where(eq(rooms.businessId, businessId)).orderBy(asc(rooms.name), asc(rooms.createdAt));

export const needsOf = (serviceId: string) =>
  db.select({ roomId: serviceRooms.roomId, needed: serviceRooms.needed }).from(serviceRooms).where(eq(serviceRooms.serviceId, serviceId));

/** Every room with the services that need it. */
export async function roomsWithServices(businessId: string) {
  const [list, links] = await Promise.all([
    ownRooms(businessId),
    db
      .select({ roomId: serviceRooms.roomId, needed: serviceRooms.needed, id: services.id, name: services.name })
      .from(serviceRooms)
      .innerJoin(services, eq(services.id, serviceRooms.serviceId))
      .where(eq(services.businessId, businessId))
      .orderBy(asc(services.sortOrder), asc(services.name)),
  ]);
  return list.map((room) => ({ ...room, services: links.filter((l) => l.roomId === room.id) }));
}

/** Who and what is in each room on one day. People in the same class are one visit. */
export async function roomDay(business: Business, date: string) {
  const [from, to] = [zonedToUtc(date, 0, business.timezone), zonedToUtc(addDaysToKey(date, 1), 0, business.timezone)];
  const rows = await db
    .select({
      roomId: serviceRooms.roomId, needed: serviceRooms.needed, serviceId: bookings.serviceId, service: services.name, color: services.color,
      staffId: bookings.staffId, person: staff.name, client: clients.name, start: bookings.startAt, end: bookings.endAt,
    })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(serviceRooms, eq(serviceRooms.serviceId, bookings.serviceId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .leftJoin(staff, eq(staff.id, bookings.staffId))
    .where(and(eq(bookings.businessId, business.id), ne(bookings.status, "cancelled"), lt(bookings.startAt, to), gt(bookings.endAt, from)))
    .orderBy(asc(bookings.startAt), asc(bookings.code));
  const visits = new Map<string, Omit<(typeof rows)[number], "client"> & { clients: string[] }>();
  for (const { client, ...row } of rows) {
    const key = [row.roomId, row.serviceId, row.staffId, row.start.getTime()].join();
    const known = visits.get(key);
    if (known) known.clients.push(client);
    else visits.set(key, { ...row, clients: [client] });
  }
  return [...visits.values()];
}
