import { requireStaffApi } from "@/server/staff";
import { reportData } from "@/server/admin/reports";
import { parseRange } from "@/lib/admin-range";
import { recordEvent } from "@/server/activity";

export async function GET(request: Request) {
  const auth = await requireStaffApi("overview.view", "admin.reports.export");
  if (!auth.ok) return auth.response;
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const range = parseRange(params, new Date());
  const { days, sources } = await reportData(range);
  const source = params.table === "sources";
  const rows = source
    ? [
        ["Signup source", "Accounts", "Workspace owners", "With online bookings"],
        ...sources.map((s) => [s.source, s.accounts, s.setup, s.booked]),
      ]
    : [
        ["Date UTC", "Signups", "Pro trials started", "Bookings created", "Of which cancelled"],
        ...days.map((d) => [d.day, d.signups, d.trials, d.bookings, d.cancelled]),
      ];
  const csv = rows
    .map((row) =>
      row
        .map((v) => {
          const raw = String(v);
          return '"' + (/^[\s=+@-]/.test(raw) ? "'" : "") + raw.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const table = source ? "sources" : "daily";
  await recordEvent({
    key: "staff.reports_export",
    category: "staff",
    actor: { type: "staff", id: auth.ctx.user.id },
    channel: "web",
    result: "ok",
    metadata: { table, from: range.firstDay, to: range.lastDay },
  });
  return new Response(csv + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="calbuz-${table}-${range.firstDay}-${range.lastDay}.csv"`,
    },
  });
}
