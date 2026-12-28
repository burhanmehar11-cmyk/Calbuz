import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  bookingCrmRecords,
  bookings,
  businesses,
  clients,
  integrationConnections,
  services,
  staff,
  type IntegrationConnection,
} from "@/db/schema";
import { enabledConnections } from "@/lib/access";
import { chatTarget, mailchimpBase } from "@/lib/app-targets";
import { extrasText } from "@/lib/extras";
import { formatDate, formatTime } from "@/lib/time";
import { appUrl } from "../messages";
import { mockLog } from "./mock";
import { integrationsMock } from "./providers";
import { seal, sealingConfigured, unseal } from "./seal";

/**
 * Apps a business connects by pasting its own webhook URL or API key (no
 * CalBuz app review or partner programme needed), all on Pro and Team:
 *   team_chat  Slack, Microsoft Teams or Google Chat: a message per booking change
 *   hubspot    a private app token: the client becomes a contact, the visit a meeting
 *   mailchimp  an API key and audience: clients with an email join the audience
 * INTEGRATIONS_MOCK=1 checks formats only and logs what would be sent.
 */

export type KeyedApp = "team_chat" | "hubspot" | "mailchimp";
export type BookingChange = "booked" | "requested" | "cancelled" | "rescheduled";

/* ---------- Team chat ---------- */

const CHAT_NAME = { slack: "Slack", teams: "Microsoft Teams", google_chat: "Google Chat" } as const;

function chatBody(chat: "slack" | "teams" | "google_chat", text: string): unknown {
  if (chat === "teams") {
    return {
      type: "message",
      attachments: [
        {
          contentType: "application/vnd.microsoft.card.adaptive",
          contentUrl: null,
          content: { $schema: "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4", body: [{ type: "TextBlock", text, wrap: true }] },
        },
      ],
    };
  }
  return { text };
}

async function postJson(url: string | URL, body: unknown, headers: Record<string, string> = {}, method = "POST") {
  const res = await fetch(url, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { ok: res.ok, status: res.status, json };
}

/* ---------- HubSpot ---------- */

const HUBSPOT = "https://api.hubapi.com";

async function hubspot(token: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${HUBSPOT}${path}`, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) throw new Error(`hubspot_${res.status}`);
  return json ?? {};
}

/* ---------- Mailchimp ---------- */

async function mailchimp(key: string, method: string, path: string, body?: unknown) {
  const base = mailchimpBase(key)!;
  const res = await fetch(`${base}${path}`, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Basic ${Buffer.from(`calbuz:${key}`).toString("base64")}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) throw new Error(`mailchimp_${res.status}`);
  return json ?? {};
}

/* ---------- Connecting ---------- */

/** Checks the pasted URL or key with the app itself, then saves it sealed. One of each app per business. */
export async function connectKeyedApp(
  businessId: string,
  app: KeyedApp,
  input: { url?: string; token?: string; listId?: string },
): Promise<{ error?: string; ok?: string }> {
  if (!sealingConfigured()) return { error: "Connections aren't set up on the server yet." };
  const mock = integrationsMock();
  let secret: string;
  let label: string;
  let externalAccountId: string;
  let settings: IntegrationConnection["settings"] = {};

  if (app === "team_chat") {
    const target = chatTarget(input.url ?? "");
    if (!target) return { error: "Paste an incoming webhook URL from Slack, a Microsoft Teams workflow or Google Chat." };
    if (!mock) {
      try {
        const r = await postJson(target.url, chatBody(target.chat, "CalBuz is connected. New, moved and cancelled bookings will appear here."));
        if (!r.ok) return { error: `${CHAT_NAME[target.chat]} refused the test message (${r.status}). Check the URL and try again.` };
      } catch {
        return { error: `${CHAT_NAME[target.chat]} didn't answer. Check the URL and try again.` };
      }
    } else mockLog({ type: "app_connect", app, chat: target.chat });
    secret = target.url.toString();
    label = CHAT_NAME[target.chat];
    externalAccountId = target.chat;
    settings = { chat: target.chat };
  } else if (app === "hubspot") {
    const token = (input.token ?? "").trim();
    if (!/^pat-[a-z0-9]+-[0-9a-f-]{20,}$/i.test(token)) return { error: "Paste a HubSpot private app access token. It starts with pat-." };
    let portal = "account";
    if (!mock) {
      try {
        await hubspot(token, "GET", "/crm/v3/objects/contacts?limit=1");
      } catch (e) {
        return { error: `HubSpot refused the token (${(e as Error).message}). It needs the contacts read and write scopes.` };
      }
      try {
        const info = await hubspot(token, "GET", "/account-info/v3/details");
        if (info.portalId) portal = String(info.portalId);
      } catch {
        // The account id is only a label.
      }
    } else mockLog({ type: "app_connect", app });
    secret = token;
    label = portal === "account" ? "HubSpot" : `HubSpot · ${portal}`;
    externalAccountId = portal;
  } else {
    const key = (input.token ?? "").trim();
    const listId = (input.listId ?? "").trim();
    if (!mailchimpBase(key)) return { error: "Paste a Mailchimp API key. It ends with your data centre, like -us21." };
    if (!/^[0-9a-z]{6,20}$/i.test(listId)) return { error: "Paste your Mailchimp audience ID (Audience → Settings → Audience name and defaults)." };
    let name = "Mailchimp audience";
    if (!mock) {
      try {
        const list = await mailchimp(key, "GET", `/lists/${encodeURIComponent(listId)}?fields=name`);
        if (typeof list.name === "string") name = list.name;
      } catch (e) {
        return { error: `Mailchimp refused the key or audience (${(e as Error).message}).` };
      }
    } else mockLog({ type: "app_connect", app, listId });
    secret = key;
    label = `Mailchimp · ${name}`;
    externalAccountId = listId;
    settings = { listId };
  }

  await db.transaction(async (tx) => {
    await tx.delete(integrationConnections).where(and(eq(integrationConnections.businessId, businessId), eq(integrationConnections.provider, app)));
    await tx.insert(integrationConnections).values({
      businessId,
      provider: app,
      externalAccountId,
      accountLabel: label,
      accessTokenEnc: seal(secret),
      settings,
      status: "active",
    });
  });
  return { ok: `${label.split(" · ")[0]} is connected.` };
}

/* ---------- Sending booking changes ---------- */

async function noteError(conn: IntegrationConnection, code: string) {
  await db.update(integrationConnections).set({ lastError: code.slice(0, 80), updatedAt: new Date() }).where(eq(integrationConnections.id, conn.id));
}

/**
 * Tells the business's connected apps about a booking change. Called after the
 * booking is saved, moved or cancelled; each app fails on its own.
 */
export async function syncKeyedApps(bookingId: string, change?: BookingChange): Promise<void> {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, bookingId) });
  if (!booking) return;
  const business = await db.query.businesses.findFirst({ where: eq(businesses.id, booking.businessId) });
  if (!business || business.suspendedAt) return;
  const rows = await db.select().from(integrationConnections).where(eq(integrationConnections.businessId, business.id));
  const apps = enabledConnections(business, rows).filter(
    (c) => (c.provider === "team_chat" || c.provider === "hubspot" || c.provider === "mailchimp") && c.status === "active" && c.accessTokenEnc,
  );
  if (!apps.length) return;
  const [service, client, person] = await Promise.all([
    db.query.services.findFirst({ where: eq(services.id, booking.serviceId) }),
    db.query.clients.findFirst({ where: eq(clients.id, booking.clientId) }),
    booking.staffId ? db.query.staff.findFirst({ where: eq(staff.id, booking.staffId) }) : Promise.resolve(undefined),
  ]);
  if (!service || !client) return;
  const what: BookingChange =
    change ?? (booking.status === "cancelled" ? "cancelled" : booking.status === "pending_approval" ? "requested" : "booked");
  if (what === "booked" && booking.status !== "confirmed") return;
  const zone = business.timezone;
  const when = `${formatDate(booking.startAt, zone)}, ${formatTime(booking.startAt, zone)} (${zone})`;
  const mock = integrationsMock();

  for (const conn of apps) {
    const secret = unseal(conn.accessTokenEnc!);
    try {
      if (conn.provider === "team_chat") {
        const head = { booked: "New booking", requested: "New booking request", cancelled: "Booking cancelled", rescheduled: "Booking moved" }[what];
        const text = [
          `${head}: ${service.name} with ${client.name}`,
          ...(booking.extras?.length ? [`Extras: ${extrasText(booking.extras)}`] : []),
          `${when}${person ? ` · ${person.name}` : ""} · #${booking.code}`,
          appUrl(`/app/bookings?q=${booking.code}`),
        ].join("\n");
        if (mock) mockLog({ type: "team_chat", chat: conn.settings.chat, bookingId, what, text });
        else {
          const target = chatTarget(secret);
          if (!target) throw new Error("chat_url");
          const r = await postJson(target.url, chatBody(target.chat, text));
          if (!r.ok) throw new Error(`chat_${r.status}`);
        }
      } else if (conn.provider === "hubspot") {
        if (!client.email) continue; // HubSpot matches contacts by email
        const [first, ...rest] = client.name.trim().split(/\s+/);
        const outcome = what === "cancelled" ? "CANCELED" : what === "rescheduled" ? "RESCHEDULED" : "SCHEDULED";
        const props = {
          hs_timestamp: booking.startAt.toISOString(),
          hs_meeting_title: `${service.name} with ${business.name}`,
          hs_meeting_body: `Booked with CalBuz (#${booking.code})${person ? ` with ${person.name}` : ""}.${booking.extras?.length ? ` Extras: ${extrasText(booking.extras)}.` : ""}`,
          hs_meeting_start_time: booking.startAt.toISOString(),
          hs_meeting_end_time: booking.endAt.toISOString(),
          hs_meeting_outcome: outcome,
        };
        const existing = await db.query.bookingCrmRecords.findFirst({
          where: and(eq(bookingCrmRecords.bookingId, booking.id), eq(bookingCrmRecords.connectionId, conn.id)),
        });
        if (mock) {
          mockLog({ type: "hubspot", bookingId, email: client.email, outcome, update: !!existing });
          if (!existing) await db.insert(bookingCrmRecords).values({ bookingId: booking.id, connectionId: conn.id, externalId: `mock_${booking.code}` });
          continue;
        }
        if (existing) {
          await hubspot(secret, "PATCH", `/crm/v3/objects/meetings/${encodeURIComponent(existing.externalId)}`, { properties: props });
          await db.update(bookingCrmRecords).set({ updatedAt: new Date() }).where(and(eq(bookingCrmRecords.bookingId, booking.id), eq(bookingCrmRecords.connectionId, conn.id)));
          continue;
        }
        if (what === "cancelled") continue;
        const up = await hubspot(secret, "POST", "/crm/v3/objects/contacts/batch/upsert", {
          inputs: [
            {
              idProperty: "email",
              id: client.email,
              properties: { email: client.email, firstname: first ?? "", lastname: rest.join(" "), ...(client.phone ? { phone: client.phone } : {}) },
            },
          ],
        });
        const contactId = (up.results as { id?: string }[] | undefined)?.[0]?.id;
        if (!contactId) throw new Error("hubspot_contact");
        const meeting = await hubspot(secret, "POST", "/crm/v3/objects/meetings", {
          properties: props,
          associations: [{ to: { id: contactId }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 200 }] }],
        });
        if (typeof meeting.id === "string") {
          await db.insert(bookingCrmRecords).values({ bookingId: booking.id, connectionId: conn.id, externalId: meeting.id }).onConflictDoNothing();
        }
      } else if (conn.provider === "mailchimp") {
        if (!client.email || what === "cancelled") continue;
        const listId = conn.settings.listId!;
        const hash = createHash("md5").update(client.email.toLowerCase()).digest("hex");
        const [first, ...rest] = client.name.trim().split(/\s+/);
        if (mock) {
          mockLog({ type: "mailchimp", bookingId, listId, hash, tags: ["CalBuz", service.name] });
          continue;
        }
        // "transactional": a client, not someone who agreed to marketing emails.
        await mailchimp(secret, "PUT", `/lists/${encodeURIComponent(listId)}/members/${hash}`, {
          email_address: client.email,
          status_if_new: "transactional",
          merge_fields: { FNAME: first ?? "", LNAME: rest.join(" ") },
        });
        await mailchimp(secret, "POST", `/lists/${encodeURIComponent(listId)}/members/${hash}/tags`, {
          tags: [
            { name: "CalBuz", status: "active" },
            { name: service.name.slice(0, 100), status: "active" },
          ],
        });
      }
      if (conn.lastError) await db.update(integrationConnections).set({ lastError: null, lastUsedAt: new Date() }).where(eq(integrationConnections.id, conn.id));
    } catch (e) {
      console.error(`[apps] ${conn.provider} failed`, bookingId, (e as Error).message);
      await noteError(conn, (e as Error).message);
    }
  }
}
