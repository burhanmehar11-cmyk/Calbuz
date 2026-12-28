import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { ipNetwork, signInIp } from "@/lib/acquisition";

/** For limits on public pages: who is asking, as a hash that is different every day, or one shared label when the address is unknown. */
export async function visitorKey(): Promise<string> {
  const ip = signInIp(await headers(), process.env.VERCEL === "1", process.env.VERCEL_ENV !== "production" && process.env.CALBUZ_TEST_IP === "1");
  if (!ip) return "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const key = process.env.INTEGRATIONS_KEY || process.env.ANTHROPIC_API_KEY || "local";
  return createHmac("sha256", key).update(`${day} ${ipNetwork(ip)}`).digest("base64url").slice(0, 22);
}
