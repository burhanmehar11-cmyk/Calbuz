"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { BillTo, Business } from "@/db/schema";
import { hasPro } from "@/lib/access";
import { cleanBillTo, MAX_INVOICE_NOTE } from "@/lib/invoices";
import { cleanWords } from "@/lib/reviews";
import { requireBusiness } from "@/server/auth";
import { emailInvoice, makeInvoice, replaceInvoice, voidInvoice } from "@/server/invoices";
import { screenIdentity } from "@/server/workspace-safety";

export type InvoiceFormState = { error?: string; ok?: string } | undefined;

const PRO = { error: "Making invoices comes with Pro." };
const GONE = { error: "This invoice wasn’t found." };
const isId = (id: string) => z.uuid().safeParse(id).success;
const readEmail = (fd: FormData) => {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  return z.email().max(200).safeParse(email).success ? email : null;
};

/** Who it's for, and the line at the end. */
async function readForm(business: Business, fd: FormData): Promise<{ billTo: BillTo; note: string | null } | { error: string }> {
  const billTo = cleanBillTo({ name: fd.get("name"), details: fd.get("details") });
  if ("error" in billTo) return billTo;
  const note = cleanWords(fd.get("note"), MAX_INVOICE_NOTE) || null;
  const unsafe = await screenIdentity(business, "invoice", billTo.name, billTo.details, note ?? "");
  return unsafe ? { error: unsafe.error } : { billTo, note };
}

/** From a booking. */
export async function createInvoice(bookingId: string, _: InvoiceFormState, fd: FormData): Promise<InvoiceFormState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return PRO;
  if (!isId(bookingId)) return { error: "This booking wasn’t found." };
  const form = await readForm(business, fd);
  if ("error" in form) return form;
  const send = fd.get("send") === "on";
  const email = readEmail(fd);
  if (send && !email) return { error: "Please check the email address." };
  const actor = { type: "user", id: user.id } as const;
  const done = await makeInvoice(business, actor, bookingId, { ...form, noTax: fd.get("tax") === "none" });
  if ("error" in done) return done;
  const { label, id } = done.invoice;
  const sent = send ? await emailInvoice(business, actor, id, email!) : null;
  refresh();
  if (!sent) return { ok: `${label} is ready.` };
  return "error" in sent ? { ok: `${label} is ready, but it wasn’t emailed. ${sent.error}` } : { ok: `${label} is ready, and on its way to ${email}.` };
}

export async function sendInvoiceTo(id: string, _: InvoiceFormState, fd: FormData): Promise<InvoiceFormState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return PRO;
  if (!isId(id)) return GONE;
  const email = readEmail(fd);
  if (!email) return { error: "Please check the email address." };
  const result = await emailInvoice(business, { type: "user", id: user.id }, id, email);
  refresh();
  return result;
}

/** Cancels one, and makes it again with other details and the next number. */
export async function redoInvoice(id: string, _: InvoiceFormState, fd: FormData): Promise<InvoiceFormState> {
  const { user, business } = await requireBusiness();
  if (!hasPro(business)) return PRO;
  if (!isId(id)) return GONE;
  const form = await readForm(business, fd);
  if ("error" in form) return form;
  const done = await replaceInvoice(business, { type: "user", id: user.id }, id, form);
  refresh();
  return "error" in done ? done : { ok: `${done.invoice.label} takes its place.` };
}

/** Works on Free too: an invoice that's wrong has to be stoppable. */
export async function cancelInvoice(id: string) {
  const { user, business } = await requireBusiness();
  if (isId(id)) await voidInvoice(business, user.id, id);
  refresh();
}
