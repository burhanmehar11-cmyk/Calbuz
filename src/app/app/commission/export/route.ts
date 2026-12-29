import { hasTeam } from "@/lib/access";
import { rateText, reportDays } from "@/lib/commission";
import { csvFile } from "@/lib/csv";
import { currencyDigits } from "@/lib/money";
import { dateKeyInZone, formatTime } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { commissionReport } from "@/server/commission";

/** For whoever does the pay: every visit of every person, in plain figures. */
export async function GET(request: Request) {
  const { business } = await requireBusiness();
  if (!hasTeam(business)) return new Response("Commission comes with Team.", { status: 403 });
  const { searchParams: sp } = new URL(request.url);
  const days = reportDays({ from: sp.get("from"), to: sp.get("to") }, dateKeyInZone(new Date(), business.timezone));
  const { people } = await commissionReport(business, days);
  const digits = currencyDigits(business.currency);
  const amount = (minor: number) => (minor / 10 ** digits).toFixed(digits);
  const header = ["Team member", "Date", "Time", "Service", "Clients", "Bookings", "Done by", "Currency", "Their part of the price, without tax", "Rate", "Commission"];
  const lines = people.flatMap((p) =>
    p.lines.map((l) => [
      p.name, l.day, formatTime(l.startAt, business.timezone), l.service, l.clients.join(", "), l.codes.join(", "), l.together > 1 ? `${l.together} people together` : "1 person",
      business.currency, amount(l.share), l.rate ? rateText(l.rate, business.currency) : "No rate", amount(l.commission),
    ]),
  );
  return csvFile([header, ...lines], `calbuz-${business.slug}-commission-${days.from}-to-${days.to}`);
}
