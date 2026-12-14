import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { siteUrl } from "@/lib/seo";

const { account, target, compute } = vi.hoisted(() => ({
  account: vi.fn(), target: vi.fn(), compute: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: { query: { businesses: { findFirst: account } } } }));
vi.mock("./public", () => ({ resolveBookingTarget: target }));
vi.mock("./availability", () => ({ loadAvailabilityInput: vi.fn() }));
vi.mock("@/lib/availability", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/availability")>(), computeAvailability: compute,
}));

function send(body: string, headers: Record<string, string> = {}) {
  return POST(new Request(siteUrl("/api/mcp"), {
    method: "POST", body,
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
  }));
}

const list = JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/list", params: {} });
async function call(name: string, args: Record<string, unknown>) {
  const res = await send(JSON.stringify({
    id: 2, jsonrpc: "2.0", method: "tools/call", params: { name, arguments: args },
  }));
  return (await res.json()).result;
}

describe("CalBuz MCP over Streamable HTTP", () => {
  it("isolates tools per request and rechecks revoked and downgraded keys", async () => {
    const key = { Authorization: "Bearer cb_" + "a".repeat(40) };
    account.mockResolvedValueOnce({ plan: "starter", id: "one", slug: "studio", timezone: "UTC" })
      .mockResolvedValueOnce({ plan: "free" }).mockResolvedValueOnce(null);
    const auth = await send(list, key);
    expect((await auth.json()).result.tools).toContainEqual(expect.objectContaining({ name: "list_bookings" }));
    const anon = await send(list);
    expect(anon.headers.get("cache-control")).toContain("no-store");
    expect((await anon.json()).result.tools.map((tool: { name: string }) => tool.name))
      .toEqual(["list_services", "get_availability", "prepare_booking"]);
    expect((await call("list_bookings", {})).isError).toBe(true);
    expect((await send(list, key)).status).toBe(401);
    expect((await send(list, key)).status).toBe(401);
  });

  it("prepares a link only while the selected opening is available", async () => {
    const start = new Date(Date.now() + 86400000).toISOString();
    const args = { business: "studio", service: "lesson", start };
    target.mockResolvedValue({
      business: { slug: "studio", timezone: "UTC", bookingWindowDays: 14, currency: "USD" },
      service: { slug: "lesson", priceMinor: 500, depositMinor: 0, couponCode: "private" },
    });
    compute.mockReturnValueOnce([{ slots: [{ start, resourceIds: ["private"] }] }])
      .mockReturnValueOnce([{ slots: [] }]);
    const response = await call("prepare_booking", args);
    expect(response.structuredContent).toMatchObject({
      reserved: false, bookingUrl: siteUrl("/studio/lesson?start=" + encodeURIComponent(start)),
    });
    expect(JSON.stringify(response)).not.toContain("private");
    expect((await call("prepare_booking", args)).isError).toBe(true);
  });

  it("rejects invalid date ranges and hides provider errors", async () => {
    const args = { business: "studio", service: "lesson" };
    expect((await call("get_availability", { ...args, days: 8 })).isError).toBe(true);
    target.mockRejectedValueOnce(new Error("sensitive provider details"));
    const response = await call("get_availability", args);
    expect(response.isError).toBe(true);
    expect(JSON.stringify(response)).not.toContain("sensitive");
  });

  it("rejects untrusted origins, invalid JSON, batches and excessive bodies", async () => {
    expect((await send(list, { Origin: "https://example.org" })).status).toBe(403);
    expect((await send("{")).status).toBe(400);
    expect((await send("[" + list + "]")).status).toBe(400);
    expect((await send(" ".repeat(65537))).status).toBe(413);
  });
});
