"use client";

import { Gift } from "lucide-react";
import { useT } from "./lang";

/** The card itself, in the business's colour. */
export function GiftCardFace({ business, amount, note, name, code, faded = false }: {
  business: string;
  amount: string;
  /** Beside the amount: "left of £50". */
  note?: string;
  name?: string | null;
  code?: string | null;
  /** It can't be used now. */
  faded?: boolean;
}) {
  const t = useT();
  return (
    <div
      className={`relative flex aspect-[8/5] w-full max-w-sm flex-col justify-between overflow-hidden rounded-[16px] bg-brand p-5 text-on-brand shadow-soft [print-color-adjust:exact] ${faded ? "opacity-60" : ""}`}
      data-testid="gift-face"
    >
      <Gift size={150} strokeWidth={1} className="pointer-events-none absolute -end-7 -bottom-8 opacity-15" aria-hidden />
      <div className="relative">
        <p className="truncate text-lg font-bold">{business}</p>
        <p className="text-sm">{t("Gift card")}</p>
      </div>
      <div className="relative">
        <p className="text-4xl font-bold tracking-[-0.02em] tabular-nums">{amount}</p>
        {note ? <p className="text-sm">{note}</p> : null}
      </div>
      <div className="relative flex min-h-6 flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 truncate text-[15px] font-semibold">{name ? t("For {name}", { name }) : ""}</p>
        {code ? <p className="font-mono text-[15px] font-semibold tracking-wide" data-testid="gift-code">{code}</p> : null}
      </div>
    </div>
  );
}
