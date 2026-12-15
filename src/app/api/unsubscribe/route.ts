import { setProductEmails } from "@/server/announcements";

/** RFC 8058 one-click unsubscribe: mail apps POST here from the List-Unsubscribe header. */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  await setProductEmails(token, false);
  // Same answer whether or not the token matched, so it can't be used to probe accounts.
  return new Response(null, { status: 204 });
}
