import { purgeSignIns } from "@/server/admin/networks";
import { sendDueReminders } from "@/server/email";
import { retryIntegrationSync } from "@/server/integrations/sync";

/**
 * Run every 10–15 minutes from any scheduler (Vercel Cron, GitHub Actions, crontab):
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/reminders
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  // Calendar events and meeting links first, so retried confirmations carry the link.
  await purgeSignIns().catch(() => console.error("Sign-in history cleanup failed"));
  const synced = await retryIntegrationSync();
  const result = await sendDueReminders();
  return Response.json({ ...result, integrationsRetried: synced }, { headers: { "Cache-Control": "no-store" } });
}
