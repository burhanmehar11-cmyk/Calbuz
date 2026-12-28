import type { Business } from "@/db/schema";
import { hasPro } from "./access";

type Account = Parameters<typeof hasPro>[0];

/** White label (Pro): what clients see carries the business's name, logo and colour, and nothing of CalBuz's. */
export const whiteLabel = (b: Account) => hasPro(b);

/**
 * Emails go fully unmarked once the plan is paid for. During the free month they have the
 * business's look with one "Sent for … by CalBuz" line, so an account that never paid
 * can't use CalBuz's shared address to send mail with no trace of where it came from.
 */
export const whiteLabelEmail = (b: Account) => b.plan !== "free";

/** The business's own booking domain, while it is live and the plan includes it. */
export function liveDomain(b: Account & Partial<Pick<Business, "customDomain" | "customDomainLiveAt">>): string | null {
  return hasPro(b) && b.customDomain && b.customDomainLiveAt ? b.customDomain : null;
}

/** A name safe to put in an email header or calendar file. */
export const headerName = (name: string) => name.replace(/["<>\\\r\n]/g, "").replace(/\s+/g, " ").trim();

/* ---------- Colours for emails and generated images, where CSS variables and color-mix don't work ---------- */

const channels = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Mixes two #RRGGBB colours: amount 0 gives `hex`, 1 gives `other`. */
export function mix(hex: string, other: string, amount: number): string {
  const [a, b] = [channels(hex), channels(other)];
  return "#" + a.map((c, i) => Math.round(c + (b[i] - c) * amount).toString(16).padStart(2, "0")).join("").toUpperCase();
}

export const rgba = (hex: string, alpha: number) => `rgba(${channels(hex).join(",")},${alpha})`;
