import "server-only";
import type { SenderDnsRecord } from "@/db/schema";
import { mockLines, mockLog } from "./integrations/mock";

/**
 * A business's own "From" address for client emails. Brevo (our mail provider) sends it once the
 * address's domain is authenticated with DNS records the owner adds. Needs BREVO_API_KEY; with
 * INTEGRATIONS_MOCK=1 a fake provider answers instead, and a test marks a domain verified by writing
 * {"type":"sender_verified","domain":"…"} to INTEGRATIONS_MOCK_FILE.
 */

const API = "https://api.brevo.com/v3";
const mock = () => process.env.INTEGRATIONS_MOCK === "1";
export const senderReady = () => mock() || !!process.env.BREVO_API_KEY;

// Mailbox providers whose domains no customer can authenticate.
const SHARED = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "hotmail.com", "outlook.com", "live.com", "msn.com",
  "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "zoho.com",
  "yandex.com", "mail.com", "calbuz.com",
]);

export function senderDomain(email: string): { domain: string } | { error: string } {
  const m = email.trim().toLowerCase().match(/^[^\s@]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/);
  if (!m) return { error: "Enter a valid email address." };
  if (SHARED.has(m[1])) return { error: `Use an address at your own domain. Addresses at ${m[1]} can't be authenticated for sending.` };
  return { domain: m[1] };
}

export class SenderError extends Error {}

async function brevo(path: string, init: RequestInit = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { "api-key": process.env.BREVO_API_KEY ?? "", accept: "application/json", "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(15_000),
  });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body: body as Record<string, unknown> | null };
}

type BrevoRecord = { type?: string; value?: string; host_name?: string; status?: boolean };
const PURPOSE: Record<string, string> = {
  brevo_code: "Proves you own the domain",
  dkim_record: "Signs your emails (DKIM)",
  dkim1Record: "Signs your emails (DKIM)",
  dkim2Record: "Signs your emails (DKIM)",
  dmarc_record: "Tells inboxes how to treat unsigned mail (DMARC)",
};

function records(body: Record<string, unknown> | null): SenderDnsRecord[] {
  const raw = (body?.dns_records ?? {}) as Record<string, BrevoRecord>;
  return Object.entries(raw)
    .filter(([, r]) => r?.value && r?.host_name !== undefined)
    .map(([key, r]) => ({
      type: r.type?.toUpperCase() === "CNAME" ? "CNAME" : "TXT",
      host: r.host_name || "@",
      value: r.value!,
      purpose: PURPOSE[key] ?? key,
      ok: !!r.status,
    }));
}

function mockRecords(domain: string, ok: boolean): SenderDnsRecord[] {
  return [
    { type: "TXT", host: "@", value: `brevo-code:mock${domain.length}`, purpose: PURPOSE.brevo_code, ok },
    { type: "TXT", host: "mail._domainkey", value: "k=rsa;p=MOCKKEY", purpose: PURPOSE.dkim_record, ok },
    { type: "TXT", host: "_dmarc", value: "v=DMARC1; p=none", purpose: PURPOSE.dmarc_record, ok },
  ];
}

/** Registers the domain with the mail provider (or finds it) and returns the DNS records to add. */
export async function startSenderDomain(domain: string): Promise<SenderDnsRecord[]> {
  if (mock()) {
    mockLog({ type: "sender_domain_created", domain });
    return mockRecords(domain, false);
  }
  const created = await brevo("/senders/domains", { method: "POST", body: JSON.stringify({ name: domain }) });
  if (created.ok && records(created.body).length) return records(created.body);
  const found = await brevo(`/senders/domains/${encodeURIComponent(domain)}`);
  if (!found.ok) throw new SenderError("The mail service couldn't set up this domain. Try again, or contact support.");
  return records(found.body);
}

/** Asks the provider to check the DNS records. Verified once every record is found. */
export async function checkSenderDomain(domain: string, email: string, name: string): Promise<{ verified: boolean; records: SenderDnsRecord[] }> {
  if (mock()) {
    const verified = mockLines().some((l) => l.type === "sender_verified" && l.domain === domain);
    mockLog({ type: "sender_domain_checked", domain, verified });
    if (verified) mockLog({ type: "sender_created", email, name });
    return { verified, records: mockRecords(domain, verified) };
  }
  await brevo(`/senders/domains/${encodeURIComponent(domain)}/authenticate`, { method: "PUT" });
  const found = await brevo(`/senders/domains/${encodeURIComponent(domain)}`);
  if (!found.ok) throw new SenderError("The mail service couldn't check this domain. Try again in a minute.");
  const verified = found.body?.authenticated === true;
  // A sender on an authenticated domain needs no confirmation email. One that exists already is fine.
  if (verified) await brevo("/senders", { method: "POST", body: JSON.stringify({ name, email }) });
  return { verified, records: records(found.body) };
}

/** "Name <email>" for a business that has a verified sender, else null (CalBuz's own address is used). */
export function businessFrom(b: { senderEmail: string | null; senderName: string | null; senderVerifiedAt: Date | null; name: string }, team: boolean) {
  if (!team || !b.senderEmail || !b.senderVerifiedAt) return null;
  const name = (b.senderName || b.name).replace(/["<>\r\n]/g, "").trim();
  return `"${name}" <${b.senderEmail}>`;
}
