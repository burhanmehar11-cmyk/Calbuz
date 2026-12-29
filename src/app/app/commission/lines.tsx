import { rateText, type CommissionLine } from "@/lib/commission";
import { formatMoney } from "@/lib/money";
import { formatDate, formatTime } from "@/lib/time";

/** The most visits listed for one person. */
export const SHOWN = 100;

/** The visits behind someone's commission, newest first. `href`: where a day's bookings are, for the owner. */
export function CommissionLines({ lines, currency, timezone, href }: { lines: CommissionLine[]; currency: string; timezone: string; href?: (day: string) => string }) {
  return (
    <ul className="divide-y divide-line border-t border-line" data-testid="commission-lines">
      {lines.slice(-SHOWN).reverse().map((l) => {
        const when = `${formatDate(l.startAt, timezone)}, ${formatTime(l.startAt, timezone)}`;
        return (
          <li key={l.codes[0]} className="flex items-baseline gap-4 py-3 text-[15px]">
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span className="font-semibold">{l.service}</span>
              {href ? <> · {l.clients.length > 3 ? `${l.clients.length} clients` : l.clients.join(", ")}</> : null}
              <span className="block text-sm text-muted">{href ? <a href={href(l.day)} className="hover:text-brand hover:underline">{when}</a> : when}</span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="font-semibold">{formatMoney(l.commission, currency, true)}</span>
              <span className="block text-sm text-muted">
                {!l.rate ? "No rate on this day" : l.rate.kind === "percent" ? `${rateText(l.rate, currency)} of ${formatMoney(l.share, currency, true)}` : l.rate.kind === "fixed" ? "For the visit" : "No commission"}
                {l.together > 1 ? ` · ${l.together} people` : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
