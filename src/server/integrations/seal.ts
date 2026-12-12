import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Seals OAuth tokens before they reach the database (AES-256-GCM).
 * INTEGRATIONS_KEY is 32 random bytes, base64 (openssl rand -base64 32).
 * Changing it disconnects every account: they must be connected again.
 */

function key(): Buffer | null {
  const raw = process.env.INTEGRATIONS_KEY?.trim();
  if (!raw) return null;
  const bytes = Buffer.from(raw, "base64");
  // Accept any string, but a proper key is 32 bytes; hash anything else to 32.
  return bytes.length === 32 ? bytes : createHash("sha256").update(raw).digest();
}

export function sealingConfigured(): boolean {
  return key() !== null;
}

export function seal(plain: string): string {
  const k = key();
  if (!k) throw new Error("INTEGRATIONS_KEY is not set");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}

export function unseal(sealed: string): string {
  const k = key();
  if (!k) throw new Error("INTEGRATIONS_KEY is not set");
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || body === undefined) throw new Error("Unreadable token");
  const decipher = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}
