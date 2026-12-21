import "server-only";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, bookings } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { unseal } from "./integrations/seal";

// Support managed automation endpoints only. Never follow a redirect to another origin.
export function webhookTarget(raw: string) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.port || u.username || u.password || u.hash || u.search) return null;
    if (u.hostname === "hooks.zapier.com" && /^\/hooks\/catch\/\d+\/[a-z0-9_-]+\/?$/i.test(u.pathname)) return u;
    if (/^hook\.(eu|us)\d+\.make\.com$/.test(u.hostname) && /^\/[a-z0-9_-]+$/i.test(u.pathname)) return u;
    if (/^[a-z0-9]+\.m\.pipedream\.net$/.test(u.hostname) && (u.pathname === "/" || u.pathname === "")) return u;
    if (/^[a-z0-9-]+\.app\.n8n\.cloud$/.test(u.hostname) && /^\/webhook(-test)?\/[a-z0-9-]+$/i.test(u.pathname)) return u;
  } catch {}
  return null;
}

export async function notifyBooking(id: string) {
  try {
    const [row] = await db
      .select({
        booking: {
          id: bookings.id,
          code: bookings.code,
          serviceId: bookings.serviceId,
          start: bookings.startAt,
          end: bookings.endAt,
          status: bookings.status,
        },
        suspendedAt: businesses.suspendedAt,
        plan: businesses.plan,
        trialEndsAt: businesses.trialEndsAt,
        paddleSubscriptionId: businesses.paddleSubscriptionId,
        url: businesses.webhookUrl,
        secret: businesses.webhookSecret,
      })
      .from(bookings)
      .innerJoin(businesses, eq(businesses.id, bookings.businessId))
      .where(eq(bookings.id, id));
    if (!row?.url || row.suspendedAt || !row.secret || !hasPro(row)) return;
    const url = webhookTarget(unseal(row.url));
    if (!url) return;
    const timestamp = String(Date.now());
    const payload = JSON.stringify({ event: "booking." + row.booking.status, booking: row.booking });
    const signature = createHmac("sha256", unseal(row.secret))
      .update(timestamp + "." + payload)
      .digest("hex");
    const response = await fetch(url, {
      method: "POST",
      body: payload,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", "X-CalBuz-Timestamp": timestamp, "X-CalBuz-Signature": signature },
    });
    await response.body?.cancel();
    if (!response.ok) console.error("Booking webhook rejected", id, response.status);
  } catch {
    console.error("Booking webhook failed", id);
  }
}
