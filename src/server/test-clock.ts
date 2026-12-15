/** Tests can move the clock with ?now=<ISO time>, only when CALBUZ_TEST_CLOCK=1 and never on Vercel production. */
export function testClock(request: Request): Date | null {
  if (process.env.CALBUZ_TEST_CLOCK !== "1" || process.env.VERCEL_ENV === "production") return null;
  const raw = new URL(request.url).searchParams.get("now");
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}
