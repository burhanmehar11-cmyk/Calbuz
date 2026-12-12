/** Details shown on the privacy policy and terms. */
export const LEGAL = {
  product: "CalBuz",
  /** The public address (APP_URL where CalBuz is hosted). */
  site: (process.env.APP_URL?.trim() || "https://calbuz.vercel.app").replace(/\/$/, ""),
  updated: "11 December 2026",
  /** Set SUPPORT_EMAIL where CalBuz is hosted; the pages show it as the contact address. */
  contactEmail: process.env.SUPPORT_EMAIL?.trim() || null,
};
