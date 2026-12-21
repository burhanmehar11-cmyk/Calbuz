import "server-only";
import { and, asc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, sessions, users } from "@/db/schema";
import { formatLongDate } from "@/lib/time";
import { recordEvent, recordEventSafe } from "./activity";
import { sendMail } from "./email";
import { appUrl } from "./messages";
import { notify } from "./notifications";
import { helloAddress, helloFrom, letter } from "./platform-email";

// One month (TRIAL_DAYS in src/lib/trial.ts).
export const trialExpiry = sql`now() + interval '30 days'`;

export async function beginTrial(userId: string, sessionId: string) {
  return db.transaction(async (tx) => {
    // Use the same workspace selection as requireBusiness, even for older accounts.
    const workspace = await tx.query.businesses.findFirst({
      where: eq(businesses.ownerId, userId),
      orderBy: asc(businesses.createdAt),
      columns: { id: true },
    });
    if (!workspace) {
      await tx
        .update(sessions)
        .set({ trialRequested: true })
        .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));
      return "/onboarding";
    }
    const [started] = await tx
      .update(businesses)
      .set({ trialEndsAt: trialExpiry })
      .where(
        and(
          eq(businesses.id, workspace.id),
          eq(businesses.ownerId, userId),
          isNull(businesses.suspendedAt), eq(businesses.plan, "free"),
          isNull(businesses.paddleSubscriptionId),
          isNull(businesses.trialEndsAt),
        ),
      )
      .returning({ id: businesses.id });
    if (started)
      await recordEvent(
        {
          key: "billing.trial_started",
          category: "billing",
          actor: { type: "user", id: userId },
          businessId: started.id,
          channel: "web",
          result: "ok",
        },
        tx,
      );
    return "/app/settings/billing";
  });
}

const DAY = 86_400_000;

/**
 * "Your free Pro ends soon": once per end date, to workspaces on free Pro (the one-month
 * trial or days given by staff) that end within the next 3 days. The daily cron runs
 * this, so the email lands 2–3 days before the end. Paying ends the free Pro, so
 * paid workspaces never match.
 */
export async function sendTrialEndingEmails(now = new Date()): Promise<number> {
  const due = await db
    .select({ id: businesses.id, name: businesses.name, timezone: businesses.timezone, trialEndsAt: businesses.trialEndsAt, ownerId: businesses.ownerId })
    .from(businesses)
    .where(
      and(
        isNull(businesses.suspendedAt), eq(businesses.plan, "free"),
        isNull(businesses.paddleSubscriptionId),
        gt(businesses.trialEndsAt, now),
        lte(businesses.trialEndsAt, new Date(now.getTime() + 3 * DAY)),
        sql`${businesses.trialEndingEmailFor} is distinct from ${businesses.trialEndsAt}`,
      ),
    )
    .limit(200);
  let sent = 0;
  for (const b of due) {
    // Claim first, so overlapping runs never send twice.
    const [claimed] = await db
      .update(businesses)
      // Copy the column itself: Postgres keeps microseconds that a JS Date would drop.
      .set({ trialEndingEmailFor: sql`${businesses.trialEndsAt}` })
      .where(and(eq(businesses.id, b.id), sql`${businesses.trialEndingEmailFor} is distinct from ${businesses.trialEndsAt}`))
      .returning({ id: businesses.id });
    if (!claimed) continue;
    const owner = await db.query.users.findFirst({ where: eq(users.id, b.ownerId) });
    if (!owner) continue;
    const ends = b.trialEndsAt!;
    const days = Math.max(1, Math.ceil((ends.getTime() - now.getTime()) / DAY));
    const date = formatLongDate(ends, b.timezone);
    const first = owner.name.split(/\s+/)[0] || owner.name;
    const { html, text } = letter(
      `Your free Pro ends in ${days} day${days === 1 ? "" : "s"}, ${first}`,
      [
        `Your free Pro on CalBuz ends on ${date}. After that, ${b.name} moves to the Free plan automatically. There's no charge, and none of your bookings, clients or services are deleted.`,
        "On Free, these switch off:\n• Premium booking page templates, your colours and fonts (and the CalBuz badge comes back)\n• Automatic WhatsApp reminders\n• Extra calendars and Zoom\n• Routing forms, Slack, HubSpot and Mailchimp\n• Deposits, packages and analytics",
        "Your Pro settings are saved, so they come straight back whenever you upgrade. Questions? Just reply to this email.",
      ],
      { label: "Keep Pro", url: appUrl("/app/settings/billing?plan=pro") },
      "You're getting this because your CalBuz workspace is on free Pro.",
      { label: "Free Pro ending soon", tone: "warn" },
    );
    try {
      await sendMail({ businessId: b.id, from: helloFrom(), replyTo: helloAddress(), to: owner.email, subject: `Your free Pro ends on ${date}`, html, text });
      sent++;
    } catch (err) {
      // Let the next run try again.
      await db.update(businesses).set({ trialEndingEmailFor: null }).where(eq(businesses.id, b.id));
      console.error("[trial] ending email failed", b.id, err);
      continue;
    }
    await notify({
      businessId: b.id,
      kind: "billing.trial_ending",
      title: `Your free Pro ends on ${date}`,
      body: "You'll move to Free automatically. Upgrade to keep Pro features.",
      href: "/app/settings/billing?plan=pro",
    });
    await recordEventSafe({
      key: "billing.trial_ending_email",
      category: "billing",
      businessId: b.id,
      actor: { type: "system" },
      target: { type: "workspace", id: b.id },
      channel: "job",
      result: "ok",
      metadata: { endsAt: ends.toISOString() },
    });
  }
  return sent;
}

/**
 * "Your free Pro has ended": once per end date, to workspaces whose free Pro ended
 * in the last 2 days and that haven't subscribed. They're already on Free (the trial
 * end is the switch), so this only asks them to upgrade. The same cron as above
 * runs it, so it lands the day the trial ends.
 */
export async function sendTrialEndedEmails(now = new Date()): Promise<number> {
  const due = await db
    .select({ id: businesses.id, name: businesses.name, timezone: businesses.timezone, trialEndsAt: businesses.trialEndsAt, ownerId: businesses.ownerId })
    .from(businesses)
    .where(
      and(
        isNull(businesses.suspendedAt), eq(businesses.plan, "free"),
        isNull(businesses.paddleSubscriptionId),
        lte(businesses.trialEndsAt, now),
        gt(businesses.trialEndsAt, new Date(now.getTime() - 2 * DAY)),
        sql`${businesses.trialEndedEmailFor} is distinct from ${businesses.trialEndsAt}`,
      ),
    )
    .limit(200);
  let sent = 0;
  for (const b of due) {
    const [claimed] = await db
      .update(businesses)
      .set({ trialEndedEmailFor: sql`${businesses.trialEndsAt}` })
      .where(and(eq(businesses.id, b.id), sql`${businesses.trialEndedEmailFor} is distinct from ${businesses.trialEndsAt}`))
      .returning({ id: businesses.id });
    if (!claimed) continue;
    const owner = await db.query.users.findFirst({ where: eq(users.id, b.ownerId) });
    if (!owner) continue;
    const first = owner.name.split(/\s+/)[0] || owner.name;
    const { html, text } = letter(
      `Your free Pro has ended, ${first}`,
      [
        `Your free month of Pro on CalBuz ended on ${formatLongDate(b.trialEndsAt!, b.timezone)}, so ${b.name} is now on the Free plan. Your booking page still works, and all your bookings, clients and services are safe.`,
        "Upgrade to Pro to switch these back on:\n• Premium booking page templates, your colours and fonts, and no CalBuz badge\n• Automatic WhatsApp reminders\n• Extra calendars and Zoom\n• Routing forms, Slack, HubSpot and Mailchimp\n• Deposits, packages and analytics",
        "Your Pro settings are saved, so everything comes straight back the moment you upgrade. Questions, or something that stopped you? Just reply to this email. We read every one.",
      ],
      { label: "Upgrade to Pro", url: appUrl("/app/settings/billing?plan=pro") },
      "You're getting this because your CalBuz workspace's free Pro has just ended.",
      { label: "Free Pro ended", tone: "warn" },
    );
    try {
      await sendMail({ businessId: b.id, from: helloFrom(), replyTo: helloAddress(), to: owner.email, subject: "Your free Pro has ended: upgrade to keep Pro features", html, text });
      sent++;
    } catch (err) {
      await db.update(businesses).set({ trialEndedEmailFor: null }).where(eq(businesses.id, b.id));
      console.error("[trial] ended email failed", b.id, err);
      continue;
    }
    await notify({
      businessId: b.id,
      kind: "billing.trial_ended",
      title: "Your free Pro has ended",
      body: "You're on Free now. Upgrade to switch your Pro features back on.",
      href: "/app/settings/billing?plan=pro",
    });
    await recordEventSafe({
      key: "billing.trial_ended_email",
      category: "billing",
      businessId: b.id,
      actor: { type: "system" },
      target: { type: "workspace", id: b.id },
      channel: "job",
      result: "ok",
      metadata: { endedAt: b.trialEndsAt!.toISOString() },
    });
  }
  return sent;
}
