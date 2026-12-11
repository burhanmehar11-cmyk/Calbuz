import { connection } from "next/server";
import { checkDatabase } from "@/server/db-check";

/** Setup check: GET /api/health says whether the database is reachable and migrated. */
export async function GET() {
  await connection(); // checked on every request, never prerendered
  const database = await checkDatabase();
  return Response.json(
    { ok: database.ok, database: database.ok ? "ok" : database.code },
    { status: database.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
