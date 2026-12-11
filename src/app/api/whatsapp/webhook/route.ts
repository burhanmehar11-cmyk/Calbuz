import { handleWebhook, verifySignature } from "@/server/whatsapp-webhook";

/**
 * WhatsApp Business Platform webhook (subscribe to "messages").
 * GET: Meta's verification handshake, using WHATSAPP_VERIFY_TOKEN.
 * POST: STOP/START replies and delivery statuses, signed with WHATSAPP_APP_SECRET.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (
    token &&
    url.searchParams.get("hub.mode") === "subscribe" &&
    url.searchParams.get("hub.verify_token") === token
  ) {
    return new Response(url.searchParams.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 401 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const result = await handleWebhook(body as Parameters<typeof handleWebhook>[0]);
  return Response.json(result);
}
