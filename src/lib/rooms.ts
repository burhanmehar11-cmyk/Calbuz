/** Rooms and equipment (Team): what the owner enters. The free-time rule is in src/lib/availability.ts. */

export const MAX_ROOMS = 50;
export const MAX_ROOM_QUANTITY = 99;
export const MAX_ROOM_NAME = 60;

export function cleanRoom(raw: { name: unknown; quantity: unknown }): { name: string; quantity: number } | { error: string } {
  const name = String(raw.name ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_ROOM_NAME).trim();
  if (!name) return { error: "Give it a name, like “Treatment room” or “Laser”." };
  const quantity = Number(raw.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ROOM_QUANTITY) return { error: `Enter how many you have, from 1 to ${MAX_ROOM_QUANTITY}.` };
  return { name, quantity };
}

/** What was ticked in a form, with how many a visit needs. `wrong` is the first one that asks for more than there are. */
export function readNeeds<T extends { id: string; max: number }>(offered: T[], fd: FormData): { needs: { id: string; needed: number }[]; wrong?: T } {
  const ticked = new Set(fd.getAll("needs").map(String));
  const needs = offered.filter((x) => ticked.has(x.id)).map((x) => ({ id: x.id, max: x.max, needed: x.max === 1 ? 1 : Number(fd.get(`needed:${x.id}`) || 1) }));
  const bad = needs.find((n) => !Number.isInteger(n.needed) || n.needed < 1 || n.needed > n.max);
  return { needs: needs.map(({ id, needed }) => ({ id, needed })), wrong: bad && offered.find((x) => x.id === bad.id) };
}
