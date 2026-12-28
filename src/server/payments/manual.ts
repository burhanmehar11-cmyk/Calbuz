import { hasPro } from "@/lib/access";
import "server-only";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, paymentClaims, paymentMethods, type Booking, type Business, type PaymentClaim, type PaymentMethod } from "@/db/schema";
import { cleanMethod, MAX_METHODS, MAX_PROOF_BYTES, sniffImage, type MethodInput } from "@/lib/payment-methods";
import { recordBookingEvent } from "../bookings";
import { invoiceLater } from "../invoices";
import { applyPayment, outstanding } from "./index";

/**
 * Manual payments: the client pays the business through its own links and
 * accounts, then taps "I've paid". The owner confirms (the booking's paid
 * amount moves) or marks it not received. CalBuz never holds the money.
 */

/** Claims one booking can make in all, so a rejected client can retry but not flood the owner. */
const MAX_CLAIMS_PER_BOOKING = 5;

export async function listMethods(businessId: string): Promise<PaymentMethod[]> {
  return db.select().from(paymentMethods).where(eq(paymentMethods.businessId, businessId)).orderBy(asc(paymentMethods.createdAt));
}

export async function addMethod(businessId: string, input: MethodInput): Promise<{ error?: string }> {
  const clean = cleanMethod(input);
  if ("error" in clean) return { error: clean.error };
  return db.transaction(async (tx) => {
    // Serialize adds for one business so two at once can't pass the limit.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`payment_methods:${businessId}`}))`);
    const [{ n }] = await tx.select({ n: count() }).from(paymentMethods).where(eq(paymentMethods.businessId, businessId));
    if (n >= MAX_METHODS) return { error: `You can add up to ${MAX_METHODS} ways to pay.` };
    const same = await tx.query.paymentMethods.findFirst({
      where: and(eq(paymentMethods.businessId, businessId), eq(paymentMethods.kind, clean.kind), eq(paymentMethods.value, clean.value)),
    });
    if (same) return { error: "You’ve already added that one." };
    await tx.insert(paymentMethods).values({ businessId, ...clean });
    return {};
  });
}

export async function removeMethod(businessId: string, methodId: string): Promise<void> {
  await db.delete(paymentMethods).where(and(eq(paymentMethods.id, methodId), eq(paymentMethods.businessId, businessId)));
}

/** A claim as the owner and client pages need it (no screenshot bytes). */
export type ClaimSummary = Pick<
  PaymentClaim,
  "id" | "methodLabel" | "amountMinor" | "currency" | "reference" | "status" | "createdAt" | "decidedAt"
> & { hasProof: boolean };

const summaryColumns = {
  id: paymentClaims.id,
  methodLabel: paymentClaims.methodLabel,
  amountMinor: paymentClaims.amountMinor,
  currency: paymentClaims.currency,
  reference: paymentClaims.reference,
  status: paymentClaims.status,
  createdAt: paymentClaims.createdAt,
  decidedAt: paymentClaims.decidedAt,
  proofType: paymentClaims.proofType,
};

function summary(row: { proofType: string | null } & Omit<ClaimSummary, "hasProof">): ClaimSummary {
  const { proofType, ...rest } = row;
  return { ...rest, hasProof: !!proofType };
}

/** Whether the client can pay this booking by the business's own methods now. */
export function claimable(booking: Booking): boolean {
  return booking.status === "confirmed" && booking.paymentStatus === "due" && outstanding(booking) > 0;
}

/** What the client's booking page shows: the business's methods and their latest claim. */
export async function manualPayState(business: Business, booking: Booking) {
  const [methods, claims] = await Promise.all([
    hasPro(business) ? listMethods(business.id) : [],
    db.select(summaryColumns).from(paymentClaims).where(eq(paymentClaims.bookingId, booking.id)).orderBy(desc(paymentClaims.createdAt)),
  ]);
  const latest = claims[0] ? summary(claims[0]) : null;
  const waiting = latest?.status === "pending";
  return {
    methods,
    latest,
    /** Show the methods and the "I've paid" form. */
    canPay: claimable(booking) && methods.length > 0 && !waiting,
    /** No more claims for this booking: ask the business instead. */
    claimsUsed: claims.length >= MAX_CLAIMS_PER_BOOKING,
  };
}

export type ClaimInput = { methodId: string; reference: string; proof: File | null };

/**
 * The client says they paid. Checks the booking can still take a payment, the
 * method is this business's, and the screenshot is a real image; then records
 * one pending claim. Returns the claim id for the owner's email.
 */
export async function submitClaim(token: string, input: ClaimInput): Promise<{ error: string } | { claimId: string; booking: Booking }> {
  const booking = await db.query.bookings.findFirst({ where: eq(bookings.manageToken, token) });
  if (!booking) return { error: "This booking wasn’t found." };
  if (!claimable(booking)) return { error: "This booking doesn’t need a payment now." };
  const method = /^[0-9a-f-]{36}$/i.test(input.methodId)
    ? await db.query.paymentMethods.findFirst({ where: and(eq(paymentMethods.id, input.methodId), eq(paymentMethods.businessId, booking.businessId)) })
    : undefined;
  if (!method) return { error: "Choose how you paid." };
  const reference = input.reference.trim().slice(0, 100) || null;

  let proof: Buffer | null = null;
  let proofType: string | null = null;
  if (input.proof && input.proof.size > 0) {
    if (input.proof.size > MAX_PROOF_BYTES) return { error: "That screenshot is too big. Use one under 2 MB." };
    const bytes = new Uint8Array(await input.proof.arrayBuffer());
    proofType = sniffImage(bytes);
    if (!proofType) return { error: "The screenshot must be a JPG, PNG or WebP image." };
    proof = Buffer.from(bytes);
  }

  const business = await db.query.businesses.findFirst({ where: (b, { eq }) => eq(b.id, booking.businessId) });
  if (!business || business.suspendedAt || !hasPro(business)) return { error: "This booking wasn’t found." };
  const result = await db.transaction(async (tx) => {
    // Lock the booking so two taps can't make two claims.
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, booking.id)).for("update");
    if (!claimable(b)) return { error: "This booking doesn’t need a payment now." };
    const claims = await tx.select({ status: paymentClaims.status }).from(paymentClaims).where(eq(paymentClaims.bookingId, b.id));
    if (claims.some((c) => c.status === "pending")) return { error: `${business.name} is already checking your payment.` };
    if (claims.length >= MAX_CLAIMS_PER_BOOKING) return { error: `Please message ${business.name} about your payment.` };
    const [row] = await tx
      .insert(paymentClaims)
      .values({
        businessId: b.businessId,
        bookingId: b.id,
        methodId: method.id,
        methodLabel: method.label,
        amountMinor: outstanding(b),
        currency: business.currency,
        reference,
        proof,
        proofType,
      })
      .returning({ id: paymentClaims.id });
    return { claimId: row.id, booking: b };
  });
  if ("error" in result) return result;
  await recordBookingEvent(result.booking, "booking.payment_claimed", { type: "client" }, {
    method: method.kind,
    currency: business.currency,
    amount_minor: outstanding(result.booking),
    has_proof: !!proof,
  });
  return result;
}

/**
 * The owner's answer to a claim. "confirmed" adds the amount to the booking
 * (at most what is still owed); "rejected" lets the client try again. Only a
 * pending claim changes, so a double tap does nothing the second time.
 */
export async function decideClaim(
  businessId: string,
  claimId: string,
  decision: "confirmed" | "rejected",
  ownerId: string,
): Promise<{ error?: string }> {
  const done = await db.transaction(async (tx) => {
    const [c] = await tx
      .update(paymentClaims)
      .set({ status: decision, decidedAt: new Date() })
      .where(and(eq(paymentClaims.id, claimId), eq(paymentClaims.businessId, businessId), eq(paymentClaims.status, "pending")))
      .returning();
    if (!c) return null;
    const booking =
      decision === "confirmed"
        ? await applyPayment(tx, c.bookingId, c.amountMinor, true)
        : (await tx.select().from(bookings).where(eq(bookings.id, c.bookingId)))[0];
    return { c, booking };
  });
  if (!done) return { error: "This payment was already checked." };
  // Money the host received from their client: host revenue, never CalBuz revenue.
  await recordBookingEvent(
    done.booking,
    decision === "confirmed" ? "booking.payment_confirmed" : "booking.payment_rejected",
    { type: "user", id: ownerId },
    { method: done.c.methodLabel, currency: done.c.currency, amount_minor: done.c.amountMinor },
  );
  if (decision === "confirmed") invoiceLater(done.booking.id);
  return {};
}

/** The screenshot, for the owner only. */
export async function claimProof(businessId: string, claimId: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(claimId)) return null;
  const [row] = await db
    .select({ proof: paymentClaims.proof, proofType: paymentClaims.proofType })
    .from(paymentClaims)
    .where(and(eq(paymentClaims.id, claimId), eq(paymentClaims.businessId, businessId)));
  return row?.proof && row.proofType ? { bytes: row.proof, type: row.proofType } : null;
}

export async function pendingClaimCount(businessId: string): Promise<number> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(paymentClaims)
    .where(and(eq(paymentClaims.businessId, businessId), eq(paymentClaims.status, "pending")));
  return n;
}

/** A claim without its screenshot bytes. */
export async function getClaim(claimId: string): Promise<Omit<PaymentClaim, "proof"> | undefined> {
  return db.query.paymentClaims.findFirst({ where: eq(paymentClaims.id, claimId), columns: { proof: false } });
}
