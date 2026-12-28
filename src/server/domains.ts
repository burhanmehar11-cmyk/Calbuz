import "server-only";
import { lookup, resolveTxt } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIPv6 } from "node:net";
import { and, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, users, type Business } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { DOMAIN_CHECK_PATH, domainProof } from "@/lib/domain-check";
import { recordEventSafe } from "./activity";
import { sendMail } from "./email";
import { mockLines } from "./integrations/mock";
import { appUrl } from "./messages";
import { adminAlertRecipients, helloAddress, helloFrom, letter } from "./platform-email";

/**
 * Booking domains (book.example.com). Client links move to the domain only while it really serves
 * this workspace, which we find out by asking it: src/proxy.ts answers DOMAIN_CHECK_PATH there with
 * a proof tied to the workspace. Checked when saved, on request and daily, so a domain that stops
 * working puts links back on CalBuz's address. With INTEGRATIONS_MOCK=1 a test makes a domain live
 * by writing {"type":"domain_live","domain":"…","live":"1"} to INTEGRATIONS_MOCK_FILE (last line wins).
 */

/** Where a booking domain's CNAME points: the hosting provider's address for this deployment. */
export const domainTarget = () => process.env.BOOKING_DOMAIN_TARGET?.trim() || "cname.vercel-dns.com";

const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 128], ["::1", 128], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["100::", 64], ["2001:db8::", 32], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const)
  PRIVATE.addSubnet(net, bits, "ipv6");

/** False for addresses inside a network: an owner's domain must never make our server call those. */
export const publicAddress = (ip: string) => !PRIVATE.check(ip, isIPv6(ip) ? "ipv6" : "ipv4");

/** GET https://host/path at an address we've already vetted: no redirects, 5 seconds, a short answer. */
function ask(host: string, address: string): Promise<string | null> {
  return new Promise((resolve) => {
    const req = request(
      {
        host: address,
        servername: host,
        path: DOMAIN_CHECK_PATH,
        headers: { host, "user-agent": "CalBuz-domain-check" },
        timeout: 5000,
        signal: AbortSignal.timeout(8000),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          return resolve(null);
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          body += chunk;
          if (body.length > 200) res.destroy();
        });
        res.on("end", () => resolve(body.trim()));
        res.on("close", () => resolve(null));
        res.on("error", () => resolve(null));
      },
    );
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    req.end();
  });
}

/** Is the workspace's challenge in the domain's TXT record at _calbuz.<host>? */
export async function ownsDomain(host: string, challenge: string): Promise<boolean> {
  if (process.env.INTEGRATIONS_MOCK === "1") return mockLines().some((l) => l.type === "domain_txt" && l.domain === host);
  const records = await resolveTxt(`_calbuz.${host}`).catch(() => []);
  return records.some((r) => r.join("") === challenge);
}

/** Does this domain answer, over https, with this workspace's page? */
export async function domainServes(host: string, businessId: string): Promise<boolean> {
  if (process.env.INTEGRATIONS_MOCK === "1")
    return mockLines().filter((l) => l.type === "domain_live" && l.domain === host).at(-1)?.live === "1";
  try {
    const { address } = await lookup(host);
    return publicAddress(address) && (await ask(host, address)) === domainProof(businessId);
  } catch {
    return false;
  }
}

type DomainRow = Pick<Business, "id" | "name" | "ownerId" | "customDomain" | "customDomainLiveAt">;

/** Checks the domain now and saves whether client links may use it. Tells the owner when that changes. */
export async function checkDomain(b: DomainRow, opts: { tellOwner?: boolean } = {}): Promise<boolean> {
  if (!b.customDomain) return false;
  let live = await domainServes(b.customDomain, b.id);
  // One bad moment on the network shouldn't move everyone's links.
  if (!live && b.customDomainLiveAt) live = await domainServes(b.customDomain, b.id);
  const own = and(eq(businesses.id, b.id), eq(businesses.customDomain, b.customDomain));
  await db.update(businesses).set({ customDomainCheckedAt: new Date() }).where(own);
  if (live === !!b.customDomainLiveAt) return live;
  const [changed] = await db
    .update(businesses)
    .set({ customDomainLiveAt: live ? new Date() : null })
    .where(and(own, live ? isNull(businesses.customDomainLiveAt) : isNotNull(businesses.customDomainLiveAt)))
    .returning({ id: businesses.id });
  if (!changed) return live;
  await recordEventSafe({
    key: live ? "domain.live" : "domain.down", category: "system", businessId: b.id, actor: { type: "worker", id: "domains" },
    channel: "job", result: "ok", metadata: { domain: b.customDomain },
  });
  if (opts.tellOwner) await tellOwner(b, live).catch((err) => console.error("[domains] owner email failed", b.id, err));
  return live;
}

/** A person still has to attach a verified domain to the hosting project, or take it off: tell the CalBuz team. */
export async function tellTeam(b: Pick<Business, "id" | "name" | "slug">, host: string, what: "connect" | "remove", ownerEmail: string) {
  const to = adminAlertRecipients();
  if (!to.length) return;
  const connect = what === "connect";
  const { html, text } = letter(
    connect ? `Connect ${host}` : `Remove ${host}`,
    connect
      ? [
          `${b.name} (/${b.slug}) added ${host} as its booking domain and proved it's theirs.`,
          `Next:\n• In Vercel, open the CalBuz project → Settings → Domains and add ${host}\n• Check that Vercel says the DNS is right. The owner was told to point a CNAME at ${domainTarget()}\n• CalBuz checks every day and emails the owner when it's live`,
        ]
      : [`${b.name} (/${b.slug}) disconnected ${host}. In Vercel, open the CalBuz project → Settings → Domains and remove it.`],
    { label: "Open the workspace", url: appUrl(`/admin/customers/${b.id}`) },
    "You're getting this because your address is set to receive CalBuz alerts.",
    { label: connect ? "Domain to connect" : "Domain to remove", tone: "warn" },
  );
  await sendMail({ from: helloFrom(), replyTo: ownerEmail, to: to.join(", "), subject: connect ? `Connect a booking domain: ${host}` : `Remove a booking domain: ${host}`, html, text }).catch((err) =>
    console.error("[domains] team email failed", b.id, err),
  );
}

async function tellOwner(b: DomainRow, live: boolean) {
  const owner = await db.query.users.findFirst({ where: eq(users.id, b.ownerId), columns: { email: true } });
  if (!owner) return;
  const { html, text } = letter(
    live ? `${b.customDomain} is live` : `${b.customDomain} has stopped working`,
    live
      ? [
          `Your booking page for ${b.name} now opens at https://${b.customDomain}.`,
          "New emails, calendar files and the links you copy from CalBuz use your own domain. Your CalBuz link keeps working too.",
        ]
      : [
          `We couldn't open your booking page at https://${b.customDomain}, so links in emails use your CalBuz address again until it's back. Your booking page itself is fine.`,
          "This usually means the domain's DNS record was changed or the domain has expired. Check both with the company where you bought the domain, then press Check again in Settings → White label.",
        ],
    { label: "Open domain settings", url: appUrl("/app/settings/white-label#domain") },
    `You're getting this because ${b.customDomain} is connected to your CalBuz workspace.`,
    { label: live ? "Domain connected" : "Needs your attention", tone: live ? "good" : "warn" },
  );
  await sendMail({ businessId: b.id, from: helloFrom(), replyTo: helloAddress(), to: owner.email, subject: live ? `${b.customDomain} is live` : `Your booking domain needs a look: ${b.customDomain}`, html, text });
}

/** From the reminders job, about once a day for each: domains that came up since they were added, and live ones that stopped. */
export async function checkDueDomains(now = new Date(), limit = 100): Promise<{ checked: number; live: number }> {
  const rows = await db.query.businesses.findMany({
    where: and(
      isNotNull(businesses.customDomain),
      isNull(businesses.suspendedAt),
      or(isNull(businesses.customDomainCheckedAt), lt(businesses.customDomainCheckedAt, new Date(now.getTime() - 20 * 3_600_000))),
    ),
    orderBy: sql`${businesses.customDomainCheckedAt} asc nulls first`,
    columns: {
      id: true, name: true, ownerId: true, customDomain: true, customDomainLiveAt: true, plan: true, trialEndsAt: true, paddleSubscriptionId: true,
    },
    limit,
  });
  const due = rows.filter(hasPro);
  let live = 0;
  // A few at a time: each can take several seconds to fail.
  for (let i = 0; i < due.length; i += 10)
    live += (await Promise.all(due.slice(i, i + 10).map((b) => checkDomain(b, { tellOwner: true }).catch(() => false)))).filter(Boolean).length;
  return { checked: due.length, live };
}
