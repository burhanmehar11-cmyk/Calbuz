import { runMessageScheduler } from "@/server/message-jobs";
import { testClock } from "@/server/test-clock";

/**
 * WhatsApp queue messages: ticket, turn alert and follow-up. Call every minute
 * from an external scheduler (cron-job.org, GitHub Actions, crontab):
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/messages
 *
 * Tests can move the clock with ?now=<ISO time>, only when CALBUZ_TEST_CLOCK=1
 * and never on Vercel production.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const now = testClock(request) ?? new Date();
  const result = await runMessageScheduler(now);
  return Response.json({ ...result, now: now.toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
