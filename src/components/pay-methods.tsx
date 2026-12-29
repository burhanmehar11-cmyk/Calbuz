"use client";

import { ExternalLink } from "lucide-react";
import type { PaymentMethod } from "@/db/schema";
import { copyValue, displayValue, isMethodKind, KIND_INFO, payUrl } from "@/lib/payment-methods";
import { CopyButton } from "./copy-button";
import { useT } from "./lang";

/** A business's own links and accounts, for someone who pays it directly. */
export function PayMethods({ methods, amountMinor, currency, reference, email }: {
  methods: PaymentMethod[];
  amountMinor: number;
  currency: string;
  /** How the business knows what the money is for: a booking's code, a gift card's number. */
  reference: string;
  email?: string | null;
}) {
  const t = useT();
  return (
    <ul className="mt-4 space-y-2.5">
      {methods.map((m) => {
        const kind = isMethodKind(m.kind) ? m.kind : "link";
        const href = payUrl(kind, m.value, { amountMinor, currency, reference, email });
        const copy = copyValue(kind, m.value);
        return (
          <li key={m.id} className="rounded-[12px] border border-line p-3" data-testid="pay-method">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {m.label}
                  {m.label !== KIND_INFO[kind].name && kind === "bank" ? <span className="font-normal text-muted"> · {t("Bank transfer")}</span> : null}
                </p>
                {href ? null : <p className="break-words font-mono text-[15px]">{displayValue(kind, m.value)}</p>}
                {m.accountName ? <p className="text-sm text-muted">{t("Account name: {name}", { name: m.accountName })}</p> : null}
              </div>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm shrink-0">
                  {t("Pay")} <ExternalLink size={14} />
                </a>
              ) : copy ? (
                <CopyButton text={copy} label={t("Copy")} what={t("{method} number", { method: m.label })} className="btn-secondary btn-sm shrink-0" />
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
