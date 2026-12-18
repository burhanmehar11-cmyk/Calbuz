import { purgeSignIns } from "@/server/admin/networks";
import { sendDueReminders } from "@/server/email";
import { retryIntegrationSync } from "@/server/integrations/sync";
import { testClock } from "@/server/test-clock";
import { sendTrialEndedEmails, sendTrialEndingEmails } from "@/server/trial";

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
  const now = testClock(request) ?? new Date();
  const synced = await retryIntegrationSync(now);
  const result = await sendDueReminders(now);
  const trialEndingEmails = await sendTrialEndingEmails(now).catch((err) => {
    console.error("Trial ending emails failed", err);
    return 0;
  });
  const trialEndedEmails = await sendTrialEndedEmails(now).catch((err) => {
    console.error("Trial ended emails failed", err);
    return 0;
  });
  return Response.json({ ...result, integrationsRetried: synced, trialEndingEmails, trialEndedEmails }, { headers: { "Cache-Control": "no-store" } });
}
