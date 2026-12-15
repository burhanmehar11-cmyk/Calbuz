import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { siteOrigin, siteUrl } from "@/lib/seo";
import { bookingsAccount } from "@/server/bookings-api";
import { createCalbuzServer } from "@/server/mcp";

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization, Origin" };
const maxBytes = 64 * 1024;

// Stateless JSON responses only. MCP clients may probe for a standalone SSE stream.
export function GET() {
  return Response.json({ server: "CalBuz MCP", transport: "Streamable HTTP", guide: siteUrl("/help/mcp") },
    { status: 405, headers: { ...headers, Allow: "POST" } });
}

function failure(status: number, message: string, code = -32000) {
  return Response.json({ jsonrpc: "2.0", id: null, error: { code, message } }, {
    status, headers: status === 401 ? { ...headers, "WWW-Authenticate": 'Bearer realm="CalBuz"' } : headers,
  });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== siteOrigin && origin !== "https://calbuz.com")
    return failure(403, "Origin denied.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return failure(415, "Send application/json.");
  if (Number(request.headers.get("content-length")) > maxBytes) return failure(413, "Request too large.");
  const reader = request.body?.getReader();
  if (!reader) return failure(400, "Missing request.", -32700);
  let parsedBody: unknown;
  try {
    const decoder = new TextDecoder();
    let size = 0;
    let body = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel();
        return failure(413, "Request too large.");
      }
      body += decoder.decode(value, { stream: true });
    }
    parsedBody = JSON.parse(body + decoder.decode());
  } catch {
    return failure(400, "Invalid JSON.", -32700);
  }
  if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody))
    return failure(400, "Send one JSON-RPC message per request.", -32600);

  try {
    const account = await bookingsAccount(request);
    if (request.headers.has("authorization") && !account) return failure(401, "Invalid or inactive booking key.");

    // No process-wide session or tool registry. A key cannot leak between Vercel requests.
    const server = createCalbuzServer(account);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request, { parsedBody });
      for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      return response;
    } finally {
      await server.close();
    }
  } catch {
    return failure(503, "CalBuz is temporarily unavailable.", -32603);
  }
}
