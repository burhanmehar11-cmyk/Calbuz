/** Details shown on the privacy policy and terms. */
export const LEGAL = {
  product: "CalBuz",
  /** The public address (APP_URL where CalBuz is hosted). */
  site: (process.env.APP_URL?.trim() || "https://calbuz.vercel.app").replace(/\/$/, ""),
  updated: "12 December 2026",
  /**
   * The person or company that sells CalBuz plans: set LEGAL_NAME where CalBuz
   * is hosted (your registered business name, or your own full name if you
   * sell as an individual). Paddle checks that the terms name the seller.
   */
  legalName: process.env.LEGAL_NAME?.trim() || "CalBuz",
  /** Where the seller is based, e.g. "Lahore, Pakistan" (LEGAL_ADDRESS). */
  legalAddress: process.env.LEGAL_ADDRESS?.trim() || null,
  /** Days in which a paid plan can be refunded in full. */
  refundDays: 14,
  /** The contact address on the support page and the policies; SUPPORT_EMAIL sets another one. */
  contactEmail: process.env.SUPPORT_EMAIL?.trim() || "hello@calbuz.com",
};
