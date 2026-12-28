import "server-only";
import { cache } from "react";
import { and, count, desc, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { db } from "@/db";
import { businesses, notifications, platformSecrets, pushSubscriptions, sessions } from "@/db/schema";
import { isPushEndpoint } from "@/lib/push-endpoint";
import { siteUrl } from "@/lib/seo";
import { recordEventSafe } from "./activity";
import { mockLog } from "./integrations/mock";
import { integrationsMock } from "./integrations/providers";
import { seal, sealingConfigured, unseal } from "./integrations/seal";

/**
 * Notifications on the owner's phone or computer (Web Push). Each device that turned them on is a row
 * tied to its session, so logging out ends them. The message is encrypted for that one device: Apple,
 * Google, Mozilla or Microsoft carry it without being able to read it. See docs/phone-app.md.
 */

type Keys = { publicKey: string; privateKey: string };
type Device = Pick<typeof pushSubscriptions.$inferSelect, "id" | "endpoint" | "p256dh" | "auth">;
type Message = { title: string; body: string | null; href: string; tag: string; unread?: number };

const KEYS = "push-keys";
/** Devices one owner can have. The oldest makes room for a new one. */
const MAX_DEVICES = 20;
/** Who the notification services can write to about our messages. */
const SUBJECT = "mailto:hello@calbuz.com";
const DAY = 86_400;

let known: { sealed: string; keys: Keys } | null = null;

const storedKeys = () => db.query.platformSecrets.findFirst({ where: eq(platformSecrets.name, KEYS) });
const freshKeys = () => seal(JSON.stringify(generateVAPIDKeys()));

/** The key pair browsers know CalBuz by: made once, kept sealed. Null until INTEGRATIONS_KEY is set. */
async function pushKeys(): Promise<Keys | null> {
  if (!sealingConfigured()) return null;
  let row = await storedKeys();
  if (!row) {
    await db.insert(platformSecrets).values({ name: KEYS, value: freshKeys() }).onConflictDoNothing();
    row = await storedKeys();
  }
  for (let tries = 0; row && tries < 2; tries++) {
    if (known?.sealed === row.value) return known.keys;
    try {
      known = { sealed: row.value, keys: JSON.parse(unseal(row.value)) as Keys };
      return known.keys;
    } catch {
      // INTEGRATIONS_KEY was changed. With new keys, each device signs up again when the app is next opened.
      console.error("[push] stored keys can't be read: making new ones");
      await db
        .update(platformSecrets)
        .set({ value: freshKeys(), createdAt: new Date() })
        .where(and(eq(platformSecrets.name, KEYS), eq(platformSecrets.value, row.value)));
      row = await storedKeys();
    }
  }
  return null;
}

/** What a browser needs to sign up for notifications, or null when they aren't set up on this server. */
export const pushPublicKey = async () => (await pushKeys())?.publicKey ?? null;

let reported = 0;

/** Tells System health that notifications aren't getting through, at most every ten minutes. */
async function report(service: string, reason: string) {
  console.error("[push] not delivered", service, reason);
  if (Date.now() - reported < 600_000) return;
  reported = Date.now();
  await recordEventSafe({ key: "push.failed", category: "system", actor: { type: "system" }, channel: "web", result: "failed", reasonCode: reason.slice(0, 80), metadata: { service } });
}

/** "gone": the app was removed or its permission withdrawn, and this address will never work again. */
async function send(device: Device, keys: Keys, m: Message): Promise<"sent" | "gone" | "failed"> {
  // Safari shows a message in this shape by itself, and other browsers hand it to public/sw.js. The address
  // is the one people sign in at (siteUrl): on another one, the phone would leave the app to open it.
  const payload = JSON.stringify({
    web_push: 8030,
    notification: {
      title: m.title,
      body: m.body ?? "",
      navigate: siteUrl(m.href),
      tag: m.tag,
      ...(m.unread === undefined ? {} : { app_badge: String(m.unread) }),
    },
  });
  const { headers, body } = generateRequestDetails({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload, {
    vapidDetails: { subject: SUBJECT, ...keys },
    TTL: DAY,
    urgency: "high",
  });
  if (integrationsMock()) {
    mockLog({ type: "push", endpoint: device.endpoint, headers, body: body.toString("base64") });
    return device.endpoint.endsWith("/gone") ? "gone" : "sent";
  }
  const service = new URL(device.endpoint).hostname;
  const { "Content-Length": _, ...sent } = headers as Record<string, string>;
  void _;
  for (let last = false; ; last = true) {
    let reason: string;
    try {
      const res = await fetch(device.endpoint, { method: "POST", headers: sent, body: new Uint8Array(body), redirect: "error", signal: AbortSignal.timeout(8000) });
      if (res.ok) return "sent";
      if (res.status === 404 || res.status === 410) return "gone";
      reason = `${res.status} ${(await res.text().catch(() => "")).slice(0, 60)}`.trim();
      if (res.status < 500 && res.status !== 429) last = true;
    } catch (err) {
      reason = (err as Error).name;
    }
    if (last) {
      await report(service, reason);
      return "failed";
    }
    await new Promise((r) => setTimeout(r, 600));
  }
}

async function deliver(devices: Device[], m: Message) {
  const keys = devices.length ? await pushKeys() : null;
  if (!keys) return { sent: 0, gone: 0, failed: devices.length };
  const results = await Promise.all(devices.map(async (d) => ({ id: d.id, result: await send(d, keys, m).catch(() => "failed" as const) })));
  const ids = (result: string) => results.filter((r) => r.result === result).map((r) => r.id);
  const [sent, gone] = [ids("sent"), ids("gone")];
  if (sent.length) await db.update(pushSubscriptions).set({ lastSentAt: new Date() }).where(inArray(pushSubscriptions.id, sent));
  if (gone.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone));
  return { sent: sent.length, gone: gone.length, failed: results.length - sent.length - gone.length };
}

const address = { id: pushSubscriptions.id, endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth };

/** What clients do, and our team's answers. News from CalBuz never buzzes anyone's phone. */
const WORTH_A_BUZZ = new Set(["booking.booked", "booking.requested", "booking.cancelled", "booking.rescheduled", "booking.paid", "gift_card.ordered", "gift_card.paid", "poll.vote", "review.new", "support.reply"]);

/** Sends something the bell shows to every device where its owner turned notifications on. Best effort. */
export async function pushNotice(n: { id: string; businessId: string; kind: string; title: string; body: string | null; href: string | null }) {
  if (!WORTH_A_BUZZ.has(n.kind)) return;
  try {
    const devices = await db
      .select({ ...address, ownerId: businesses.ownerId, brand: businesses.name })
      .from(businesses)
      .innerJoin(pushSubscriptions, eq(pushSubscriptions.userId, businesses.ownerId))
      .innerJoin(sessions, and(eq(sessions.id, pushSubscriptions.sessionId), gt(sessions.expiresAt, new Date())))
      .where(eq(businesses.id, n.businessId));
    if (!devices.length) return;
    const { ownerId, brand } = devices[0];
    const brands = await unreadByBrand(ownerId);
    const href = n.href ?? "/app";
    // With several brands: say which one this is about, and open it there.
    const several = brands.length > 1;
    await deliver(devices, {
      title: n.title,
      body: several ? [brand, n.body].filter(Boolean).join(": ") : n.body,
      href: several ? `/app/open?${new URLSearchParams({ brand: n.businessId, to: href })}` : href,
      tag: n.id,
      unread: brands.reduce((sum, b) => sum + b.unread, 0),
    });
  } catch (err) {
    console.error("[push] notice failed", n.kind, err);
  }
}

/** Unread notifications in each of an owner's brands. Cached per request. */
export const unreadByBrand = cache((ownerId: string) =>
  db
    .select({ id: businesses.id, unread: count(notifications.id) })
    .from(businesses)
    .leftJoin(notifications, and(eq(notifications.businessId, businesses.id), isNull(notifications.readAt)))
    .where(eq(businesses.ownerId, ownerId))
    .groupBy(businesses.id),
);

type Session = { id: string; userId: string };
export type NewDevice = { endpoint: string; p256dh: string; auth: string; name: string };

const size = (key: string) => Buffer.from(key, "base64url").length;

/** Signs this session's device up. False when the browser's notification service isn't one we know. */
export async function saveDevice(session: Session, d: NewDevice): Promise<boolean> {
  if (!isPushEndpoint(d.endpoint) || size(d.p256dh) !== 65 || size(d.auth) < 16) {
    console.error("[push] device refused", URL.canParse(d.endpoint) ? new URL(d.endpoint).hostname : "no address");
    return false;
  }
  const row = { userId: session.userId, sessionId: session.id, p256dh: d.p256dh, auth: d.auth, device: d.name };
  await db.transaction(async (tx) => {
    // A browser has one address at a time; when it changes, the one before it is dead.
    await tx.delete(pushSubscriptions).where(and(eq(pushSubscriptions.sessionId, session.id), ne(pushSubscriptions.endpoint, d.endpoint)));
    await tx.insert(pushSubscriptions).values({ ...row, endpoint: d.endpoint }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row });
    const old = await tx
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, session.userId))
      .orderBy(desc(pushSubscriptions.createdAt))
      .offset(MAX_DEVICES);
    if (old.length) await tx.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, old.map((o) => o.id)));
  });
  return true;
}

export async function removeDevice(session: Session) {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.sessionId, session.id));
}

/** Where the owner turned notifications on, this device first. */
export async function listDevices(session: Session) {
  const rows = await db
    .select({ id: pushSubscriptions.id, name: pushSubscriptions.device, sessionId: pushSubscriptions.sessionId, lastSentAt: pushSubscriptions.lastSentAt, createdAt: pushSubscriptions.createdAt })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, session.userId))
    .orderBy(desc(pushSubscriptions.createdAt));
  return rows
    .map(({ sessionId, ...d }) => ({ ...d, here: sessionId === session.id }))
    .sort((a, b) => Number(b.here) - Number(a.here));
}

/** Logs a device out, say a lost phone: that ends its notifications too. Not for the device asking. */
export async function logOutDevice(session: Session, id: string) {
  const device = await db.query.pushSubscriptions.findFirst({
    where: and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, session.userId), ne(pushSubscriptions.sessionId, session.id)),
    columns: { sessionId: true },
  });
  if (device) await db.delete(sessions).where(and(eq(sessions.id, device.sessionId), eq(sessions.userId, session.userId)));
  return !!device;
}

const elsewhere = (session: Session) => and(eq(sessions.userId, session.userId), ne(sessions.id, session.id));

/** Is this person logged in on another device? With or without notifications. */
export const loggedInElsewhere = async (session: Session) => (await db.$count(sessions, and(elsewhere(session), gt(sessions.expiresAt, new Date())))) > 0;

/** For a lost device that isn't in the list, because its notifications were off. */
export async function logOutElsewhere(session: Session) {
  await db.delete(sessions).where(elsewhere(session));
}

/** The first notification a device gets, and the "Send a test" button. */
export async function pushToDevice(session: Session, m: Pick<Message, "title" | "body">): Promise<"sent" | "gone" | "failed"> {
  const devices = await db.select(address).from(pushSubscriptions).where(eq(pushSubscriptions.sessionId, session.id));
  const r = await deliver(devices, { ...m, href: "/app", tag: `test-${Date.now()}` });
  return r.sent ? "sent" : r.gone || !devices.length ? "gone" : "failed";
}

/** How many devices are signed up: one owner's, or everyone's for System health. */
export const countDevices = (userId?: string) => db.$count(pushSubscriptions, userId ? eq(pushSubscriptions.userId, userId) : undefined);
