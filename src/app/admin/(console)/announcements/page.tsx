import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-header";
import { ANNOUNCEMENTS } from "@/lib/announcements";
import { requireStaff } from "@/server/staff";
import { announcementEmail, announcementSender, announcementStats, MAX_DIRECT } from "@/server/announcements";
import { Panel, Stat } from "../ui";
import { DirectSendForm, SendForm } from "./forms";

export const metadata = { title: "Announcements" };
export const maxDuration = 300;

async function Announcements() {
  await requireStaff("settings.manage", "admin.announcements");
  const items = await Promise.all(ANNOUNCEMENTS.map(async (a) => ({ a, stats: await announcementStats(a.key) })));
  return (
    <>
      <h1 className="text-[34px] font-bold tracking-tight">Announcements</h1>
      <p className="mb-5 text-muted">
        Product news for every account: a notification in the app, and an email for those who haven&apos;t
        unsubscribed. Each account gets each announcement once.
      </p>
      {items.map(({ a, stats }) => {
        const { html } = announcementEmail(a, "Alex Morgan", "00000000-0000-0000-0000-000000000000");
        return (
          <div key={a.key} className="mb-10 space-y-5" data-testid={`announcement-${a.key}`}>
            <div className="grid gap-4 sm:grid-cols-4">
              <Stat label="Accounts" value={stats.users} sub="Registered users" />
              <Stat label="Reached" value={stats.delivered} sub={`${stats.remaining} still to go`} />
              <Stat label="Emailed" value={stats.emailed} sub={`${stats.failed} failed`} />
              <Stat label="Unsubscribed" value={stats.optedOut} sub="In-app notification only" />
            </div>
            <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
              <Panel title={a.subject}>
                <iframe title="Email preview" srcDoc={html} className="h-[720px] w-full rounded-[12px] border border-line bg-white" />
              </Panel>
              <div className="space-y-5">
                <Panel title="From">
                  <p className="text-sm font-semibold" data-testid="announcement-from">{announcementSender(a).from}</p>
                  <p className="mt-1 text-sm text-muted">Replies go to {announcementSender(a).replyTo}.</p>
                </Panel>
                <Panel title="In-app notification">
                  <p className="font-bold">{a.notification.title}</p>
                  <p className="mt-1 text-sm text-muted">{a.notification.body}</p>
                </Panel>
                <Panel title="Send">
                  {a.note ? <p className="mb-3 rounded-[10px] bg-accent/15 px-3 py-2 text-sm text-ink">{a.note}</p> : null}
                  <SendForm k={a.key} remaining={stats.remaining} failed={stats.failed} />
                </Panel>
                <Panel title="Send to specific people">
                  <DirectSendForm k={a.key} max={MAX_DIRECT} />
                </Panel>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}
export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Announcements />
    </Suspense>
  );
}
