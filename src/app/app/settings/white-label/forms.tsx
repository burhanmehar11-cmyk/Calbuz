"use client";

import { useActionState, useState, useTransition } from "react";
import { CopyButton } from "@/components/copy-button";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { checkDomainNow, saveDomain, type DomainState } from "./actions";

/** The DNS records for the domain being typed, then a check that they're in place. */
export function DomainForm({ initial, challenge, target }: { initial: string; challenge: string; target: string }) {
  const [state, action] = useActionState<DomainState, FormData>(saveDomain, undefined);
  const [pending, start] = useTransition();
  const [host, setHost] = useState(initial);
  const clean = host.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/.]+$/, "") || "book.example.com";
  const records = [
    { type: "TXT", name: `_calbuz.${clean}`, value: challenge, why: "Proves the domain is yours" },
    { type: "CNAME", name: clean, value: target, why: "Points the domain at your booking page" },
  ];
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(() => action(fd)); }} data-testid="domain-form">
      <label className="label">
        1. Choose the address
        <input className="field" name="host" value={host} onChange={(e) => setHost(e.target.value)} placeholder="book.example.com" autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={260} />
      </label>
      <div>
        <p className="label">2. Add these two records where you manage the domain</p>
        <ul className="mt-2 divide-y divide-line rounded-[12px] border border-line" data-testid="domain-records">
          {records.map((r) => (
            <li key={r.type} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
              <span className="w-14 font-bold">{r.type}</span>
              <span className="min-w-0 flex-1 basis-56">
                <code className="block break-all">{r.name}</code>
                <code className="block break-all text-muted">{r.value}</code>
                <span className="text-xs text-muted">{r.why}</span>
              </span>
              <CopyButton text={r.value} label="Copy value" className="btn-ghost btn-sm" />
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">
          In GoDaddy, Namecheap, Cloudflare and similar, the name is often just the part before your domain, like{" "}
          <code>_calbuz.{clean.split(".")[0]}</code> and <code>{clean.split(".")[0]}</code>. In Cloudflare, set the CNAME to &ldquo;DNS only&rdquo;.
        </p>
      </div>
      <FormStatus state={state} />
      <SubmitButton className="btn-primary btn-sm" busy={pending}>3. Verify domain</SubmitButton>
    </form>
  );
}

/** "Check again", with any other buttons for the domain beside it. */
export function CheckDomainButton({ children }: { children?: React.ReactNode }) {
  const [state, action] = useActionState<DomainState>(checkDomainNow, undefined);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary btn-sm" disabled={pending} onClick={() => start(() => action())}>
          {pending ? "Checking…" : "Check again"}
        </button>
        {children}
      </div>
      <FormStatus state={state} />
    </div>
  );
}
