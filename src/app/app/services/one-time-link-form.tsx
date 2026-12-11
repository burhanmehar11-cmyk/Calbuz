"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { createSingleUseLink } from "../actions";

/** Pick a service, say who it's for, get a link that works for one booking. */
export function OneTimeLinkForm({ services, origin }: { services: { id: string; name: string }[]; origin: string }) {
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [label, setLabel] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-[16px] border border-line bg-white p-5">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-tint text-brand">
          <Link2 size={18} />
        </span>
        <div>
          <h2 className="font-extrabold text-ink">Make a one-time link</h2>
          <p className="text-sm text-muted">
            For a VIP, a rebooking or a hard-to-fit client. It works once, even for hidden services.
          </p>
        </div>
      </div>
      <form
        className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (!serviceId) return;
          start(async () => {
            const token = await createSingleUseLink(serviceId, label);
            const url = `${origin}/s/${token}`;
            setLink(url);
            setLabel("");
            await copy(url);
          });
        }}
      >
        <div>
          <label className="label" htmlFor="otl-service">
            Service
          </label>
          <select id="otl-service" className="field" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="otl-label">
            Who is it for? <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="otl-label"
            className="field"
            value={label}
            maxLength={80}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Sana, wedding party"
          />
        </div>
        <button className="btn-primary" disabled={pending || !serviceId}>
          {pending ? "Making…" : "Create link"}
        </button>
      </form>
      {link ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[12px] bg-success/10 px-4 py-3 text-sm">
          <Check size={16} className="text-success" />
          <span className="font-semibold text-success">{copied ? "Copied:" : "Ready:"}</span>
          <code className="truncate text-ink">{link}</code>
          <button type="button" onClick={() => copy(link)} className="btn-ghost btn-sm ml-auto">
            <Copy size={14} /> Copy
          </button>
        </div>
      ) : null}
    </div>
  );
}
