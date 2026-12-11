/** Details shown on the privacy policy and terms. */
export const LEGAL = {
  product: "CalBuz",
  site: "https://calbuz.vercel.app",
  updated: "11 December 2026",
  /** Set SUPPORT_EMAIL where CalBuz is hosted; the pages show it as the contact address. */
  contactEmail: process.env.SUPPORT_EMAIL?.trim() || null,
};
