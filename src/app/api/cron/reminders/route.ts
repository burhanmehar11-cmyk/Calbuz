import { forgetLoginLinks } from "@/server/account-access";
import { purgeSignIns } from "@/server/admin/networks";
import { forgetVisitors } from "@/server/ai/usage";
import { checkDueDomains } from "@/server/domains";
import { sendDueReminders } from "@/server/email";
import { runGiftCards } from "@/server/gift-cards";
import { retryIntegrationSync } from "@/server/integrations/sync";
import { runInvoices } from "@/server/invoices";
import { testClock } from "@/server/test-clock";
import { sendTrialEndedEmails, sendTrialEndingEmails } from "@/server/trial";
import { runWaitlists } from "@/server/waitlist";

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
  await forgetLoginLinks().catch(() => console.error("Login link cleanup failed"));
  await forgetVisitors().catch(() => console.error("AI visitor cleanup failed"));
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
  const waitlists = await runWaitlists(now).catch((err) => {
    console.error("Waiting list checks failed", err);
    return null;
  });
  const giftCards = await runGiftCards(now).catch((err) => {
    console.error("Gift card checks failed", err);
    return null;
  });
  const invoices = await runInvoices(now).catch((err) => {
    console.error("Invoice checks failed", err);
    return null;
  });
  // Last: a domain that doesn't answer takes seconds to give up on.
  const domains = await checkDueDomains(now).catch((err) => {
    console.error("Booking domain checks failed", err);
    return null;
  });
  return Response.json({ ...result, integrationsRetried: synced, trialEndingEmails, trialEndedEmails, waitlists, giftCards, invoices, domains }, { headers: { "Cache-Control": "no-store" } });
}
