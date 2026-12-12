import "server-only";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { IntegrationConnection } from "@/db/schema";
import { accessToken, IntegrationError, markBroken } from "./oauth";
import { integrationsMock } from "./providers";

/**
 * Calls to the calendar and video APIs: busy times, events and meetings.
 * Google Calendar API v3, Microsoft Graph v1.0, Zoom API v2.
 * In mock mode (INTEGRATIONS_MOCK=1) busy times come from
 * INTEGRATIONS_MOCK_FILE (JSON lines {"type":"busy","provider","start","end"})
 * and every event or meeting made or removed is appended to it.
 */

export interface Busy {
  start: Date;
  end: Date;
}

export interface NewEvent {
  title: string;
  description: string;
  start: Date;
  end: Date;
  location?: string | null;
  /** Ask Google Calendar to attach a Meet link. */
  withMeet?: boolean;
}

/* ---------- Mock ---------- */

function mockLines(): Record<string, string>[] {
  const file = process.env.INTEGRATIONS_MOCK_FILE;
  if (!file || !existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}
function mockLog(entry: Record<string, unknown>) {
  const file = process.env.INTEGRATIONS_MOCK_FILE;
  if (file) appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
}

/* ---------- HTTP with one retry after a refused token ---------- */

async function call(conn: IntegrationConnection, url: string, init: RequestInit = {}, okStatuses: number[] = []): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await accessToken(conn);
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok || okStatuses.includes(res.status)) return res;
    if (res.status === 401 && attempt === 0) {
      conn.expiresAt = new Date(0); // force a refresh, then try once more
      continue;
    }
    if (res.status === 401) await markBroken(conn, "unauthorized");
    throw new IntegrationError(`http_${res.status}`, `${conn.provider} answered ${res.status}`);
  }
  throw new IntegrationError("unreachable", "unreachable");
}

/* ---------- Calendars ---------- */

export async function busyTimes(conn: IntegrationConnection, from: Date, to: Date): Promise<Busy[]> {
  if (integrationsMock()) {
    return mockLines()
      .filter((l) => l.type === "busy" && l.provider === conn.provider)
      .map((l) => ({ start: new Date(l.start), end: new Date(l.end) }))
      .filter((b) => b.end > from && b.start < to);
  }
  if (conn.provider === "google_calendar") {
    const res = await call(conn, "https://www.googleapis.com/calendar/v3/freeBusy", {
      method: "POST",
      body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: "primary" }] }),
    });
    const json = (await res.json()) as { calendars?: Record<string, { busy?: { start: string; end: string }[] }> };
    return (json.calendars?.primary?.busy ?? []).map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
  }
  if (conn.provider === "outlook_calendar") {
    const out: Busy[] = [];
    let url: string | null =
      `https://graph.microsoft.com/v1.0/me/calendarView?startDateTime=${encodeURIComponent(from.toISOString())}` +
      `&endDateTime=${encodeURIComponent(to.toISOString())}&$select=start,end,showAs,isCancelled&$top=200`;
    for (let page = 0; url && page < 5; page++) {
      const res = await call(conn, url, { headers: { Prefer: 'outlook.timezone="UTC"' } });
      const json = (await res.json()) as {
        value?: { start: { dateTime: string }; end: { dateTime: string }; showAs?: string; isCancelled?: boolean }[];
        "@odata.nextLink"?: string;
      };
      for (const e of json.value ?? []) {
        if (e.isCancelled || e.showAs === "free" || e.showAs === "workingElsewhere") continue;
        out.push({ start: new Date(`${e.start.dateTime.replace(/Z?$/, "")}Z`), end: new Date(`${e.end.dateTime.replace(/Z?$/, "")}Z`) });
      }
      url = json["@odata.nextLink"] ?? null;
    }
    return out;
  }
  return [];
}

export async function createCalendarEvent(conn: IntegrationConnection, ev: NewEvent): Promise<{ id: string; meetUrl?: string }> {
  if (integrationsMock()) {
    const id = `mock-event-${randomUUID()}`;
    const meetUrl = ev.withMeet && conn.provider === "google_calendar" ? `https://meet.google.com/mock-${id.slice(-8)}` : undefined;
    mockLog({ type: "event_created", provider: conn.provider, id, title: ev.title, start: ev.start, end: ev.end, meetUrl });
    return { id, meetUrl };
  }
  if (conn.provider === "google_calendar") {
    const body: Record<string, unknown> = {
      summary: ev.title,
      description: ev.description,
      start: { dateTime: ev.start.toISOString() },
      end: { dateTime: ev.end.toISOString() },
      ...(ev.location ? { location: ev.location } : {}),
    };
    if (ev.withMeet) body.conferenceData = { createRequest: { requestId: randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } };
    const res = await call(conn, "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=none", {
      method: "POST",
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as { id: string; hangoutLink?: string };
    return { id: json.id, meetUrl: json.hangoutLink };
  }
  if (conn.provider === "outlook_calendar") {
    const utc = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "");
    const res = await call(conn, "https://graph.microsoft.com/v1.0/me/events", {
      method: "POST",
      body: JSON.stringify({
        subject: ev.title,
        body: { contentType: "text", content: ev.description },
        start: { dateTime: utc(ev.start), timeZone: "UTC" },
        end: { dateTime: utc(ev.end), timeZone: "UTC" },
        ...(ev.location ? { location: { displayName: ev.location } } : {}),
      }),
    });
    const json = (await res.json()) as { id: string };
    return { id: json.id };
  }
  throw new IntegrationError("not_calendar", "Not a calendar");
}

export async function deleteCalendarEvent(conn: IntegrationConnection, id: string): Promise<void> {
  if (integrationsMock()) return void mockLog({ type: "event_deleted", provider: conn.provider, id });
  if (conn.provider === "google_calendar") {
    await call(conn, `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}?sendUpdates=none`, { method: "DELETE" }, [404, 410]);
  } else if (conn.provider === "outlook_calendar") {
    await call(conn, `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(id)}`, { method: "DELETE" }, [404]);
  }
}

/* ---------- Zoom ---------- */

export async function createZoomMeeting(conn: IntegrationConnection, m: { topic: string; start: Date; minutes: number }): Promise<{ id: string; joinUrl: string }> {
  if (integrationsMock()) {
    const id = String(Math.floor(1e10 + Math.random() * 9e10));
    const joinUrl = `https://zoom.us/j/${id}`;
    mockLog({ type: "meeting_created", provider: "zoom", id, topic: m.topic, start: m.start, joinUrl });
    return { id, joinUrl };
  }
  const res = await call(conn, "https://api.zoom.us/v2/users/me/meetings", {
    method: "POST",
    body: JSON.stringify({
      topic: m.topic.slice(0, 200),
      type: 2,
      start_time: m.start.toISOString().replace(/\.\d{3}Z$/, "Z"),
      duration: m.minutes,
      timezone: "UTC",
      settings: { join_before_host: false, waiting_room: true },
    }),
  });
  const json = (await res.json()) as { id: number | string; join_url: string };
  return { id: String(json.id), joinUrl: json.join_url };
}

export async function deleteZoomMeeting(conn: IntegrationConnection, id: string): Promise<void> {
  if (integrationsMock()) return void mockLog({ type: "meeting_deleted", provider: "zoom", id });
  await call(conn, `https://api.zoom.us/v2/meetings/${encodeURIComponent(id)}`, { method: "DELETE" }, [404]);
}
