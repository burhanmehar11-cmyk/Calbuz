"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { hasPro, hasTeam } from "@/lib/access";
import { recordEventSafe } from "@/server/activity";
import { requireBusiness } from "@/server/auth";
import { checkDomain, ownsDomain, tellTeam } from "@/server/domains";
import { screenIdentity } from "@/server/workspace-safety";

export type DomainState = { error?: string; ok?: string } | undefined;

const LIVE = "Your domain is live. Links you share and emails to clients use it now.";

/** Saves the booking domain once its TXT record proves the owner controls it. */
export async function saveDomain(_: DomainState, fd: FormData): Promise<DomainState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Your own booking domain requires Pro." };
  const host = String(fd.get("host") ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/.]+$/, "");
  if (
    !business.domainChallenge ||
    host.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z]{2,63}$/.test(host) ||
    /(^|\.)(calbuz\.com|vercel\.app|localhost)$/.test(host)
  )
    return { error: "Enter a subdomain of a domain you own, such as book.example.com." };
  const unsafe = await screenIdentity(business, "domain", host);
  if (unsafe) return unsafe;
  if (!(await ownsDomain(host, business.domainChallenge)))
    return { error: "We can't see the TXT record yet. Check its name and value, then try again: new records can take up to an hour to appear." };
  if (host !== business.customDomain) {
    try {
      await db.update(businesses).set({ customDomain: host, customDomainLiveAt: null, customDomainCheckedAt: null }).where(eq(businesses.id, business.id));
    } catch {
      return { error: "That domain is already connected to another CalBuz workspace." };
    }
    await recordEventSafe({ key: "domain.verified", category: "customer", businessId: business.id, actor: { type: "user", id: user.id }, channel: "web", result: "ok", metadata: { domain: host } });
  }
  const live = await checkDomain({ ...business, customDomain: host, customDomainLiveAt: host === business.customDomain ? business.customDomainLiveAt : null });
  if (!live) await tellTeam(business, host, "connect", user.email);
  refresh();
  return { ok: live ? LIVE : "Verified: the domain is yours. We're connecting it now and will email you when it's live. Until then, links keep using your CalBuz address." };
}

/** Team: the business's logo, name and colour in place of CalBuz's in its own dashboard. */
export async function saveDashboardBrand(_: DomainState, fd: FormData): Promise<DomainState> {
  const { user, business } = await requireBusiness();
  if (!hasTeam(business)) return { error: "Your brand in the dashboard requires Team." };
  const on = fd.get("on") === "on";
  await db.update(businesses).set({ dashboardBrand: on }).where(eq(businesses.id, business.id));
  await recordEventSafe({ key: "dashboard.brand", category: "staff", businessId: business.id, actor: { type: "user", id: user.id }, channel: "web", result: "ok", metadata: { on } });
  refresh();
  return { ok: on ? "Saved. Your dashboard has your brand now." : "Saved. Your dashboard shows CalBuz again." };
}

export async function checkDomainNow(): Promise<DomainState> {
  const { business } = await requireBusiness();
  if (!business.customDomain || !hasPro(business)) return { error: "Add your domain first." };
  const live = await checkDomain(business);
  refresh();
  return live ? { ok: LIVE } : { error: `Not live yet: https://${business.customDomain} doesn't open your booking page. Check the CNAME record. If it's right, we may still be connecting the domain on our side.` };
}

/** Allowed on every plan, so a downgraded workspace can still let go of its domain. */
export async function removeDomain() {
  const { user, business } = await requireBusiness();
  if (!business.customDomain) return;
  await db.update(businesses).set({ customDomain: null, customDomainLiveAt: null, customDomainCheckedAt: null }).where(eq(businesses.id, business.id));
  await recordEventSafe({ key: "domain.removed", category: "customer", businessId: business.id, actor: { type: "user", id: user.id }, channel: "web", result: "ok", metadata: { domain: business.customDomain } });
  await tellTeam(business, business.customDomain, "remove", user.email);
  refresh();
}
