import { csvFile } from "@/lib/csv";
import type { InvoiceState } from "@/lib/invoices";
import { currencyDigits } from "@/lib/money";
import { taxLabel } from "@/lib/tax";
import { requireBusiness } from "@/server/auth";
import { INVOICE_VIEWS, invoicesForExport } from "@/server/invoices";

const STATUS: Record<InvoiceState, string> = { paid: "Paid", part: "Partly paid", open: "To pay", overdue: "Overdue", off: "Booking cancelled", void: "Cancelled" };

/** For a bookkeeper: plain figures. A cancelled invoice keeps its line and number, and counts for nothing. */
export async function GET(request: Request) {
  const { business } = await requireBusiness();
  const { searchParams: sp } = new URL(request.url);
  const period = sp.get("period") ?? "";
  const rows = await invoicesForExport(business, { q: sp.get("q") ?? "", view: INVOICE_VIEWS.find((v) => v === sp.get("view")), period });
  const header = ["Number", "Date", "Status", "For", "Address and tax number", "Service", "Visit", "Booking", "Currency", "Without tax", "Tax", "Total", "Paid", "Tax rates", "To be paid by", "Client", "Email"];
  const lines = rows.map(({ invoice: i, booking, client, paid, state }) => {
    const digits = currencyDigits(i.currency);
    const amount = (minor: number) => ((state === "void" ? 0 : minor) / 10 ** digits).toFixed(digits);
    return [
      i.label, i.issuedOn, STATUS[state], i.buyer.name, i.buyer.details.replace(/\n+/g, ", "), i.lines[0].text, i.visitOn, booking?.code, i.currency,
      amount(i.totalMinor - i.taxMinor), amount(i.taxMinor), amount(i.totalMinor), amount(paid),
      i.tax?.lines.map((l) => `${taxLabel(l)}: ${amount(l.minor)}`).join(" | "), i.dueOn, client?.name, client?.email,
    ];
  });
  return csvFile([header, ...lines], `calbuz-${business.slug}-invoices${/^[a-z-]+$/.test(period) ? `-${period}` : ""}`);
}
