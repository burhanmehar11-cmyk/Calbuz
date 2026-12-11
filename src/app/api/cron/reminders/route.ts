import { sendDueReminders } from "@/server/email";

/**
 * Run every 10–15 minutes from any scheduler (Vercel Cron, GitHub Actions, crontab):
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/reminders
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await sendDueReminders();
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
