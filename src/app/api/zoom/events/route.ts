import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationConnections } from "@/db/schema";
import { recordEventSafe } from "@/server/activity";
import { urlValidation, verifyZoomSignature, zoomSecretToken } from "@/server/integrations/zoom-events";

/**
 * Zoom app events. When someone removes CalBuz from their Zoom account
 * (app_deauthorized), their Zoom connection and its tokens are deleted at once.
 * Register https://<APP_URL>/api/zoom/events in the Zoom app with the
 * "App deauthorized" event, and set ZOOM_WEBHOOK_SECRET_TOKEN to its Secret Token.
 */
export async function POST(request: Request) {
  const secret = zoomSecretToken();
  if (!secret) return new Response("Not set up", { status: 503 });
  const raw = await request.text();
  if (!verifyZoomSignature(raw, request.headers.get("x-zm-request-timestamp"), request.headers.get("x-zm-signature"), secret))
    return new Response("Bad signature", { status: 401 });

  let event: { event?: string; payload?: { plainToken?: string; user_id?: string; account_id?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  if (event.event === "endpoint.url_validation" && typeof event.payload?.plainToken === "string")
    return Response.json(urlValidation(event.payload.plainToken, secret));

  if (event.event === "app_deauthorized" && event.payload?.user_id) {
    const removed = await db
      .delete(integrationConnections)
      .where(and(eq(integrationConnections.provider, "zoom"), eq(integrationConnections.externalAccountId, event.payload.user_id)))
      .returning({ businessId: integrationConnections.businessId });
    for (const r of removed)
      await recordEventSafe({
        key: "integration.deauthorized",
        category: "system",
        actor: { type: "system" },
        businessId: r.businessId,
        channel: "api",
        result: "ok",
        metadata: { provider: "zoom" },
      });
  }
  return new Response(null, { status: 200 });
}
