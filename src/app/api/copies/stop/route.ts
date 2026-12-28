import { answerCopy } from "@/server/copies";

const tokenOf = (req: Request) => new URL(req.url).searchParams.get("t") ?? "";

/** RFC 8058 one-click: a mail app's own "Unsubscribe" button on a colleague's copy posts here. */
export async function POST(req: Request) {
  await answerCopy(tokenOf(req), false);
  // The same answer whether or not the token matched.
  return new Response(null, { status: 204 });
}

/** Older mail apps open the address instead: show them the page with the button. */
export async function GET(req: Request) {
  return new Response(null, { status: 303, headers: { Location: `/c/${encodeURIComponent(tokenOf(req))}` } });
}
