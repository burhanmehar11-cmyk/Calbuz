import { hasPro } from "@/lib/access";
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  bookings,
  businesses,
  clients,
  integrationConnections,
  payments,
  services,
  type Booking,
  type Business,
  type IntegrationConnection,
  type Payment,
} from "@/db/schema";
import { isDeposit } from "@/lib/booking-price";
import { PAYPAL_CURRENCIES, paypalValue, stripeAmount } from "@/lib/money";
import { recordBookingEvent } from "../bookings";
import { invoiceLater } from "../invoices";
import { clientUrl, manageUrl } from "../messages";
import { IntegrationError } from "../integrations/oauth";
import { clientId, clientSecret, integrationsMock, PROVIDERS } from "../integrations/providers";
import { captureOrder, createOrder, getOrder } from "./paypal";
import { createCheckout, expireSession, getSession, stripeMissingSetup, type StripeSession } from "./stripe";

export type PayProvider = "stripe" | "paypal";

/** How long a checkout stays open (Stripe allows 30 minutes at the least). */
const CHECKOUT_MINUTES = 31;

export function paypalMissingSetup(): string[] {
  if (integrationsMock()) return [];
  const p = PROVIDERS.paypal;
  return [clientId(p) ? null : p.env[0], clientSecret(p) ? null : p.env[1]].filter((x): x is string => !!x);
}

/** The business's connected payment accounts that can take money now. */
export async function activePaymentAccounts(businessId: string): Promise<Partial<Record<PayProvider, IntegrationConnection>>> {
  const rows = await db
    .select()
    .from(integrationConnections)
    .where(
      and(
        eq(integrationConnections.businessId, businessId),
        inArray(integrationConnections.provider, ["stripe", "paypal"]),
        eq(integrationConnections.status, "active"),
      ),
    );
  const out: Partial<Record<PayProvider, IntegrationConnection>> = {};
  for (const r of rows) out[r.provider as PayProvider] ??= r;
  return out;
}

export const outstanding = (b: Pick<Booking, "amountDueMinor" | "amountPaidMinor">) => Math.max(0, b.amountDueMinor - b.amountPaidMinor);

/** Which online payments the client can use for this booking now (in display order). */
export async function payOptions(business: Business, booking: Booking): Promise<PayProvider[]> {
  if (!hasPro(business) || booking.status !== "confirmed" || booking.paymentStatus !== "due" || outstanding(booking) <= 0) return [];
  const accounts = await activePaymentAccounts(business.id);
  const out: PayProvider[] = [];
  if (accounts.stripe && !stripeMissingSetup().length) out.push("stripe");
  if (accounts.paypal && !paypalMissingSetup().length && PAYPAL_CURRENCIES.has(business.currency.toUpperCase())) out.push("paypal");
  return out;
}

/** Whether the business can take payments online at all (for wording before a booking exists). */
export async function takesOnlinePayments(business: Business): Promise<boolean> {
  if (!hasPro(business)) return false;
  const accounts = await activePaymentAccounts(business.id);
  return (
    (!!accounts.stripe && !stripeMissingSetup().length) ||
    (!!accounts.paypal && !paypalMissingSetup().length && PAYPAL_CURRENCIES.has(business.currency.toUpperCase()))
  );
}

/**
 * Opens a Stripe Checkout or PayPal order for what the client still owes and
 * returns where to send them. An open checkout of the same kind is reused; an
 * open one of the other kind is closed so the client can't pay twice.
 */
export async function startCheckout(manageToken: string, provider: PayProvider): Promise<{ url: string } | { error: string }> {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.manageToken, manageToken) });
  if (!booking) return { error: "not_found" };
  const [business, service, client] = await Promise.all([
    db.query.businesses.findFirst({ where: eq(businesses.id, booking.businessId) }),
    db.query.services.findFirst({ where: eq(services.id, booking.serviceId) }),
    db.query.clients.findFirst({ where: eq(clients.id, booking.clientId) }),
  ]);
  if (!business || business.suspendedAt || !service || !client) return { error: "not_found" };
  if (!(await payOptions(business, booking)).includes(provider)) return { error: "unavailable" };
  const conn = (await activePaymentAccounts(business.id))[provider]!;
  const amount = outstanding(booking);
  const currency = business.currency.toUpperCase();
  const now = new Date();

  const open = await db
    .select()
    .from(payments)
    .where(and(eq(payments.bookingId, booking.id), eq(payments.status, "pending")));
  for (const p of open) {
    const live = p.expiresAt && p.expiresAt > new Date(now.getTime() + 2 * 60_000);
    if (live && p.provider === provider && p.amountMinor === amount && p.checkoutUrl && p.connectionId === conn.id) return { url: p.checkoutUrl };
    if (p.provider === "stripe" && p.externalId && live) {
      const acct = await db.query.integrationConnections.findFirst({ where: eq(integrationConnections.id, p.connectionId ?? "") });
      if (acct) await expireSession(acct.externalAccountId, p.externalId);
    }
    // A PayPal order that isn't captured moves no money; it just won't be captured now.
    await db.update(payments).set({ status: "expired" }).where(and(eq(payments.id, p.id), eq(payments.status, "pending")));
  }

  const deposit = isDeposit(booking, service);
  const what = deposit ? `Deposit: ${service.name}` : service.name;
  const description = `${what} with ${business.name} (booking #${booking.code})`;
  const expiresAt = new Date(now.getTime() + CHECKOUT_MINUTES * 60_000);
  const [row] = await db
    .insert(payments)
    .values({ businessId: business.id, bookingId: booking.id, connectionId: conn.id, provider, amountMinor: amount, currency, expiresAt })
    .returning();
  // The client pays and comes back on the address they book at: the business's own domain if it has one.
  const back = manageUrl(business, booking);
  try {
    let externalId: string;
    let url: string | null;
    if (provider === "stripe") {
      const s = await createCheckout({
        account: conn.externalAccountId,
        paymentId: row.id,
        bookingId: booking.id,
        amount: stripeAmount(amount, currency),
        currency,
        name: what,
        description,
        email: client.email,
        successUrl: clientUrl(business, `/api/payments/stripe/success?b=${booking.manageToken}&session_id={CHECKOUT_SESSION_ID}`),
        cancelUrl: back,
        expiresAt,
      });
      externalId = s.id;
      url = s.url;
    } else {
      const o = await createOrder({
        paymentId: row.id,
        bookingId: booking.id,
        merchantId: conn.externalAccountId,
        currency,
        value: paypalValue(amount, currency),
        description,
        brandName: business.name,
        returnUrl: clientUrl(business, `/api/payments/paypal/return?b=${booking.manageToken}`),
        cancelUrl: back,
      });
      externalId = o.id;
      url = o.approveUrl;
    }
    if (!url) throw new IntegrationError("no_url", "No checkout page came back");
    await db.update(payments).set({ externalId, checkoutUrl: url }).where(eq(payments.id, row.id));
    await recordBookingEvent(booking, "booking.payment_started", { type: "client" }, { provider, currency, amount_minor: amount });
    return { url };
  } catch (err) {
    const code = err instanceof IntegrationError ? err.code : "error";
    console.error(`[payments] ${provider} checkout failed for booking ${booking.id}:`, err instanceof Error ? err.message : err);
    await db.update(payments).set({ status: "failed" }).where(eq(payments.id, row.id));
    await recordBookingEvent(booking, "booking.payment_failed", { type: "client" }, { provider }, "failed", code);
    return { error: "failed" };
  }
}

/**
 * Marks a payment paid and adds it to the booking, once: a second call (the
 * webhook after the return page, or the other way round) changes nothing.
 */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Adds money the client paid to a booking, inside the caller's transaction
 * (the booking row is locked). Paying what was due makes it "paid" when that
 * was the full price, else "deposit_paid". With `capAtDue`, only what is
 * still owed is added, so a payment the owner already recorded by hand isn't
 * counted twice.
 */
export async function applyPayment(tx: Tx, bookingId: string, amountMinor: number, capAtDue = false): Promise<Booking> {
  const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId)).for("update");
  const service = await tx.query.services.findFirst({ where: eq(services.id, b.serviceId) });
  const add = capAtDue ? Math.min(amountMinor, outstanding(b)) : amountMinor;
  const paid = b.amountPaidMinor + add;
  const status =
    b.paymentStatus === "due" && paid >= b.amountDueMinor
      ? isDeposit(b, service ?? { priceMinor: 0 })
        ? ("deposit_paid" as const)
        : ("paid" as const)
      : b.paymentStatus;
  const [updated] = await tx.update(bookings).set({ amountPaidMinor: paid, paymentStatus: status }).where(eq(bookings.id, b.id)).returning();
  return updated;
}

export async function markPaid(paymentId: string, ref: string | null): Promise<boolean> {
  const changed = await db.transaction(async (tx) => {
    const [p] = await tx
      .update(payments)
      .set({ status: "paid", paidAt: new Date(), paymentRef: ref })
      .where(and(eq(payments.id, paymentId), inArray(payments.status, ["pending", "expired", "failed"])))
      .returning();
    if (!p) return null;
    const updated = await applyPayment(tx, p.bookingId, p.amountMinor);
    return { p, booking: updated };
  });
  if (!changed) return false;
  // Money the host received from their client: host revenue, never CalBuz revenue.
  await recordBookingEvent(changed.booking, "booking.payment_received", { type: "client" }, {
    provider: changed.p.provider,
    currency: changed.p.currency,
    amount_minor: changed.p.amountMinor,
  });
  invoiceLater(changed.booking.id);
  return true;
}

async function paymentBy(provider: PayProvider, externalId: string): Promise<Payment | undefined> {
  return db.query.payments.findFirst({ where: and(eq(payments.provider, provider), eq(payments.externalId, externalId)) });
}

/** A Stripe Checkout Session we've heard about (return page or webhook): record it if it's paid. */
export async function settleStripeSession(sessionId: string, known?: StripeSession): Promise<Payment | undefined> {
  const p = await paymentBy("stripe", sessionId);
  if (!p) return undefined;
  if (p.status === "paid") return p;
  const conn = p.connectionId ? await db.query.integrationConnections.findFirst({ where: eq(integrationConnections.id, p.connectionId) }) : undefined;
  if (!conn && !known) return p;
  const s = known ?? (await getSession(conn!.externalAccountId, sessionId));
  if (s.paid) await markPaid(p.id, s.paymentIntent);
  else if (s.status === "expired") await db.update(payments).set({ status: "expired" }).where(and(eq(payments.id, p.id), eq(payments.status, "pending")));
  return db.query.payments.findFirst({ where: eq(payments.id, p.id) });
}

/**
 * A PayPal order the client approved (return page or webhook): capture it,
 * unless the booking was paid meanwhile, and record the capture.
 */
export async function settlePaypalOrder(orderId: string): Promise<Payment | undefined> {
  const p = await paymentBy("paypal", orderId);
  if (!p || p.status === "paid") return p;
  let order = await getOrder(orderId);
  if (order.status === "APPROVED") {
    const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, p.bookingId) });
    if (!booking || outstanding(booking) <= 0 || booking.status === "cancelled") {
      await db.update(payments).set({ status: "expired" }).where(eq(payments.id, p.id));
      return db.query.payments.findFirst({ where: eq(payments.id, p.id) });
    }
    order = await captureOrder(orderId);
  }
  if (order.captureStatus === "COMPLETED") await markPaid(p.id, order.captureId);
  else if (order.captureStatus === "DECLINED" || order.captureStatus === "FAILED") {
    await db.update(payments).set({ status: "failed" }).where(and(eq(payments.id, p.id), eq(payments.status, "pending")));
  }
  return db.query.payments.findFirst({ where: eq(payments.id, p.id) });
}

/** A PayPal capture finished later (webhook): record it by our payment id (custom_id). */
export async function settlePaypalCapture(paymentId: string, captureId: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return;
  const p = await db.query.payments.findFirst({ where: and(eq(payments.id, paymentId), eq(payments.provider, "paypal")) });
  if (p) await markPaid(p.id, captureId);
}
