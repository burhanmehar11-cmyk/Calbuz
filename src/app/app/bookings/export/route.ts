import { bookingTotal } from "@/lib/booking-price";
import { csvFile } from "@/lib/csv";
import { extrasText } from "@/lib/extras";
import { formatMoney } from "@/lib/money";
import { dateKeyInZone, formatTime } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { bookingsForView, parseBookingView } from "@/server/owner";

export async function GET(request: Request) {
  const { business } = await requireBusiness();
  const url = new URL(request.url);
  const view = parseBookingView(url.searchParams.get("view"));
  const q = url.searchParams.get("q")?.slice(0, 80) ?? "";
  const type = url.searchParams.get("type") ?? "";
  const items = await bookingsForView(business.id, view, new Date(), q, /^[0-9a-f-]{36}$/i.test(type) ? type : undefined);
  const tz = business.timezone;

  const header = [
    "Date",
    "Start",
    "End",
    "Service",
    "Staff",
    "Client",
    "Phone",
    "Email",
    "Status",
    "Attendance",
    "Payment",
    "Amount due",
    "Amount paid",
    "Source",
    "Code",
    "Client time zone",
    "Answers",
    "Extras",
    "Total",
    "Gift card",
    "Tax in total",
    "Invoice",
  ];
  const rows = items.map(({ booking, client, service, staffName, invoice }) => [
    dateKeyInZone(booking.startAt, tz),
    formatTime(booking.startAt, tz, false),
    formatTime(booking.endAt, tz, false),
    service.name,
    staffName,
    client.name,
    client.phone,
    client.email,
    booking.status,
    booking.attendance,
    booking.paymentStatus,
    formatMoney(booking.amountDueMinor, business.currency),
    formatMoney(booking.amountPaidMinor, business.currency),
    booking.source,
    booking.code,
    booking.inviteeTimezone,
    booking.answers ? Object.entries(booking.answers).map(([k, v]) => `${k}: ${v}`).join(" | ") : "",
    extrasText(booking.extras ?? []),
    booking.packageRootId ? "" : formatMoney(bookingTotal(booking, service), business.currency),
    booking.giftMinor ? formatMoney(booking.giftMinor, business.currency) : "",
    booking.taxMinor ? formatMoney(booking.taxMinor, business.currency) : "",
    invoice?.label,
  ]);
  return csvFile([header, ...rows], `calbuz-${business.slug}-${view}`);
}
