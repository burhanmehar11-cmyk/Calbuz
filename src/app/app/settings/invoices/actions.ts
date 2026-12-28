"use server";

import { eq, max } from "drizzle-orm";
import { refresh } from "next/cache";
import { db } from "@/db";
import { services } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { readInvoiceSettings } from "@/lib/invoices";
import { MAX_MONEY } from "@/lib/money";
import { readTax, withTax } from "@/lib/tax";
import { requireBusiness } from "@/server/auth";
import { saveInvoicing, saveTaxSettings } from "@/server/invoices";
import { screenIdentity } from "@/server/workspace-safety";

export type InvoicingState = { error?: string; ok?: string } | undefined;

export async function saveTax(_: InvoicingState, fd: FormData): Promise<InvoicingState> {
  const { user, business } = await requireBusiness();
  const read = readTax(fd);
  if ("error" in read) return read;
  const { tax } = read;
  if (tax && !business.tax && !hasPro(business)) return { error: "Adding tax to your prices comes with Pro." };
  const [{ top }] = await db.select({ top: max(services.priceMinor) }).from(services).where(eq(services.businessId, business.id));
  if (withTax(top ?? 0, tax).total > MAX_MONEY) return { error: "With this tax on top, your dearest service costs more than a booking can. Please lower its price first." };
  await saveTaxSettings(business, user.id, tax);
  refresh();
  return { ok: tax ? "Saved. New bookings use this from now on. Bookings you already have keep their price." : "Saved. New bookings have no tax on them." };
}

export async function saveInvoices(_: InvoicingState, fd: FormData): Promise<InvoicingState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return { error: "Invoices come with Pro." };
  const form = readInvoiceSettings(fd);
  if ("error" in form) return form;
  const { name, details, note } = form.settings;
  const unsafe =
    (name === business.name ? undefined : await screenIdentity(business, "workspace", name)) ??
    (await screenIdentity(business, "invoice", details, note ?? ""));
  if (unsafe) return { error: unsafe.error };
  const was = fd.get("was");
  const result = await saveInvoicing(business, user.id, form, typeof was === "string" ? was : null);
  refresh();
  return result;
}
