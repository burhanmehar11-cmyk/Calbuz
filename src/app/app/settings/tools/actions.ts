"use server";
import { screenIdentity } from "@/server/workspace-safety";

import { resolveTxt } from "node:dns/promises";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { sha256, randomToken } from "@/lib/password";
import { requireBusiness } from "@/server/auth";
import { seal, sealingConfigured } from "@/server/integrations/seal";
import { senderStatus } from "@/server/whatsapp";
import { businessSender } from "@/server/whatsapp-connect";
import { webhookTarget } from "@/server/automation";
import { COLORS } from "./colors";
import { normalizeGaId, normalizePixelId } from "@/lib/after-booking";

export async function saveTool(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string; secret?: string }> {
  const { business } = await requireBusiness();
  const action = fd.get("tool");
  if (!hasPro(business) && !["remove-domain", "remove-hook", "remove-key"].includes(String(action)))
    return { error: "Requires Pro." };
  const save = async (patch: Partial<typeof businesses.$inferInsert>) => {
    await db.update(businesses).set(patch).where(eq(businesses.id, business.id));
    refresh();
  };
  switch (action) {
    case "brand": {
      const headline = String(fd.get("headline") ?? "").trim().slice(0, 90);
      const unsafe = await screenIdentity(business, "headline", headline);
      if (unsafe) return unsafe;
      const color = String(fd.get("color"));
      if (!COLORS.includes(color)) return { error: "Choose a theme." };
      await save({
        brandColor: color,
        brandHeadline: headline || null,
      });
      break;
    }
    case "reminders": {
      if (fd.has("enabled") && !(await businessSender(business.id)) && (senderStatus().mode === "missing" || business.reminderCredits < 1))
        return { error: "Connect your WhatsApp number in Integrations, or get reminder credits." };
      await save({ automaticReminders: fd.has("enabled") });
      break;
    }
    case "domain": {
      const host = String(fd.get("host") ?? "")
        .trim()
        .toLowerCase();
      if (
        !business.domainChallenge ||
        host.length > 253 ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z]{2,63}$/.test(host) ||
        /\.(calbuz\.com|vercel\.app|localhost)$/.test(host)
      )
        return { error: "Enter a booking subdomain, such as book.example.com." };
      const unsafe = await screenIdentity(business, "domain", host);
      if (unsafe) return unsafe;
      const records = await resolveTxt("_calbuz." + host).catch(() => []);
      if (!records.some((r) => r.join("") === business.domainChallenge))
        return { error: "The verification record is missing. Check the TXT value and allow time for DNS to update." };
      try {
        await save({ customDomain: host });
      } catch {
        return { error: "Could not connect that domain. Check if it is already linked." };
      }
      return { ok: "Domain ownership verified. Contact CalBuz support to finish setup before sharing the link." };
    }
    case "analytics": {
      const id = normalizeGaId(String(fd.get("gaId") ?? ""));
      if (id === "invalid") return { error: "Enter a Google tag ID that starts with G- or AW-." };
      await save({ gaMeasurementId: id });
      return { ok: id ? "Google Analytics is on for your booking pages." : "Google Analytics is off." };
    }
    case "pixel": {
      const id = normalizePixelId(String(fd.get("pixelId") ?? ""));
      if (id === "invalid") return { error: "Enter your Meta Pixel ID: the 15 or 16 digit number from Events Manager." };
      await save({ metaPixelId: id });
      return { ok: id ? "Meta Pixel is on for your booking pages." : "Meta Pixel is off." };
    }
    case "remove-domain":
      await save({ customDomain: null });
      break;
    case "key": {
      const key = "cb_" + randomToken(32);
      await save({ apiKeyHash: sha256(key) });
      return { ok: "Copy your new API key now. Any previous key was revoked.", secret: key };
    }
    case "remove-key":
      await save({ apiKeyHash: null });
      break;
    case "hook": {
      const url = webhookTarget(String(fd.get("url")));
      if (!url) return { error: "Use a Zapier Catch Hook, Make, n8n Cloud or Pipedream webhook URL." };
      if (!sealingConfigured()) return { error: "Webhook encryption needs to be configured first." };
      const secret = randomToken(32);
      await save({ webhookUrl: seal(url.href), webhookSecret: seal(secret) });
      return { ok: "Copy the new signing secret now.", secret };
    }
    case "remove-hook":
      await save({ webhookUrl: null, webhookSecret: null });
      break;
    default:
      return { error: "Choose a setting." };
  }
  return { ok: "Saved." };
}
