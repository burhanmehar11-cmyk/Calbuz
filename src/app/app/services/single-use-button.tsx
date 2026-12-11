"use client";

import { useState, useTransition } from "react";
import { Check, Link2 } from "lucide-react";
import { createSingleUseLink } from "../actions";

/** Makes a one-time booking link for this service and copies it. */
export function SingleUseButton({ serviceId, origin }: { serviceId: string; origin: string }) {
  const [pending, start] = useTransition();
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className="btn-secondary btn-sm"
        disabled={pending}
        title="A link that works for one booking. Also works for hidden services."
        onClick={() =>
          start(async () => {
            const label = window.prompt("Who is this link for? (optional)") ?? "";
            const token = await createSingleUseLink(serviceId, label);
            const url = `${origin}/s/${token}`;
            setLink(url);
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              setCopied(false);
            }
          })
        }
      >
        {copied ? <Check size={15} /> : <Link2 size={15} />}
        {pending ? "Making…" : copied ? "Copied" : "One-time link"}
      </button>
      {link && !copied ? (
        <input readOnly value={link} className="field w-44 py-1 text-xs" onFocus={(e) => e.target.select()} aria-label="One-time link" />
      ) : null}
    </span>
  );
}
