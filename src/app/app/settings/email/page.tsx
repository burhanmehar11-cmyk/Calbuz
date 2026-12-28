import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckCircle2, CircleDashed } from "lucide-react";
import { hasTeam } from "@/lib/access";
import { CopyButton } from "@/components/copy-button";
import { PageSkeleton } from "@/components/page-header";
import { PlanLock } from "@/components/plan-lock";
import { requireBusiness } from "@/server/auth";
import { senderReady } from "@/server/sender";
import { removeSender } from "./actions";
import { CheckSenderButton, SenderForm } from "./forms";

export const metadata: Metadata = { title: "Email sender" };

async function Sender() {
  const { business: b } = await requireBusiness();
  if (!hasTeam(b)) return <PlanLock feature="Send client emails from your own address" team />;
  const verified = !!b.senderVerifiedAt && !!b.senderEmail;
  return (
    <div className="space-y-6">
      <section className="card p-5" data-testid="sender-status">
        <h2 className="font-bold">Send from your own email address</h2>
        <p className="mt-1 text-sm text-muted">
          Confirmations, reminders and other client emails come from your address (for example hello@yourdomain.com) instead of
          our shared one. Replies go straight to you.
        </p>
        <p className="mt-3 flex items-center gap-2 text-sm font-semibold">
          {verified ? (
            <><CheckCircle2 size={17} className="text-success" /> Sending as {b.senderName || b.name} &lt;{b.senderEmail}&gt;</>
          ) : b.senderEmail ? (
            <><CircleDashed size={17} className="text-muted" /> Waiting for DNS records for {b.senderEmail}. Until then, emails come from &ldquo;{b.name}&rdquo; at our shared address.</>
          ) : (
            <><CircleDashed size={17} className="text-muted" /> Emails come from &ldquo;{b.name}&rdquo; at our shared calbuz.com address now.</>
          )}
        </p>
      </section>
      {senderReady() ? (
        <section className="card p-5">
          <h2 className="mb-3 font-bold">{b.senderEmail ? "Change sender" : "Add your address"}</h2>
          <SenderForm name={b.senderName ?? b.name} email={b.senderEmail ?? ""} />
        </section>
      ) : (
        <p className="card p-5 text-sm text-muted">Custom sender addresses are being switched on. Contact support to set yours up.</p>
      )}
      {b.senderEmail && b.senderDns?.length ? (
        <section className="card p-5" data-testid="sender-dns">
          <h2 className="font-bold">DNS records for {b.senderEmail.split("@")[1]}</h2>
          <p className="mb-4 mt-1 text-sm text-muted">
            Add these at the company that manages your domain (GoDaddy, Namecheap, Cloudflare, Google Domains…). Leave any records you
            already have. Then check them here.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="text-left text-muted"><th className="pb-2 pr-3">Type</th><th className="pb-2 pr-3">Host / name</th><th className="pb-2 pr-3">Value</th><th className="pb-2">Status</th></tr></thead>
              <tbody className="divide-y divide-line">
                {b.senderDns.map((r) => (
                  <tr key={r.host + r.value}>
                    <td className="py-2 pr-3 font-semibold">{r.type}</td>
                    <td className="py-2 pr-3"><code>{r.host}</code></td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2"><code className="max-w-72 truncate">{r.value}</code><CopyButton text={r.value} label="Copy" className="btn-ghost btn-sm" /></div>
                      <span className="text-xs text-muted">{r.purpose}</span>
                    </td>
                    <td className="py-2">{r.ok || verified ? <span className="font-semibold text-success">Found</span> : <span className="text-muted">Not yet</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-start gap-3">
            <CheckSenderButton />
            <form action={removeSender}><button className="btn-ghost btn-sm text-alert">Stop using this address</button></form>
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default function EmailSenderPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Sender />
    </Suspense>
  );
}
