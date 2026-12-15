import { bookingsAccount, readBookings } from "@/server/bookings-api";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const account = await bookingsAccount(request);
  if (!account) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
  if (!Number.isSafeInteger(after) || after < 0 || after > 2147483647)
    return Response.json({ error: "invalid_cursor" }, { status: 400, headers });
  return Response.json(await readBookings(account.id, after), { headers });
}
