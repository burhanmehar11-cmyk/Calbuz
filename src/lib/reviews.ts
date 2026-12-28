import type { Booking, Business, ReviewSettings } from "@/db/schema";
import { hasPro } from "./access";

/**
 * Reviews (Pro): stars and words from people who had a booking. The client's page, the owner's and the daily
 * emails share these rules. Hiding a review takes it off the page, but the average still counts it, and the page
 * says that some aren't shown: a rating without the bad ones would mislead people.
 */

/** How long after a visit someone can write a review, or change theirs. */
export const REVIEW_DAYS = 90;
/** Nobody is asked by the same business more often than this, and not for a year after they left a review. */
export const ASK_AGAIN_DAYS = 90;
export const REVIEWED_DAYS = 365;
export const MAX_REVIEW = 1000;
export const MAX_REPLY = 600;
export const MAX_REVIEW_NAME = 40;

const DAY = 86_400_000;

type Account = Pick<Business, "plan" | "trialEndsAt" | "reviews">;

/** The business's choices, or null while reviews are off. */
export const reviewSettings = (b: Account): ReviewSettings | null => (hasPro(b) ? b.reviews : null);

/** Has this visit happened, so that the client can say how it was? */
export function canReview(b: Account, booking: Pick<Booking, "status" | "attendance" | "source" | "endAt">, now: Date): boolean {
  const ago = now.getTime() - booking.endAt.getTime();
  return !!reviewSettings(b) && booking.status === "confirmed" && booking.attendance !== "no_show" && booking.source !== "imported" && ago >= 0 && ago < REVIEW_DAYS * DAY;
}

/** "Ann Baker" → "Ann B.": what the form suggests to show. */
export function publicName(full: string): string {
  const [first = "", ...rest] = full.trim().split(/\s+/);
  const initial = [...(rest.at(-1) ?? "")][0];
  return `${first.slice(0, MAX_REVIEW_NAME - 3)}${initial ? ` ${initial.toUpperCase()}.` : ""}`;
}

export function cleanReview(raw: { rating: unknown; body: unknown; name: unknown }): { rating: number; body: string; name: string } | { error: string } {
  const rating = Number(raw.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Choose from one to five stars." };
  const name = String(raw.name ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_REVIEW_NAME).trim();
  if (!name) return { error: "Enter a name to show with your review." };
  return { rating, name, body: cleanWords(raw.body, MAX_REVIEW) };
}

/** Free text as people type it: line breaks stay, but never more than one empty line. */
export const cleanWords = (raw: unknown, max: number) =>
  String(raw ?? "").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max).trim();

const PLACES: [RegExp, string][] = [
  [/(^|\.)(google\.[a-z.]+|g\.page|goo\.gl)$/, "Google"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "Facebook"],
  [/(^|\.)tripadvisor\.[a-z.]+$/, "Tripadvisor"],
  [/(^|\.)trustpilot\.com$/, "Trustpilot"],
  [/(^|\.)yelp\.[a-z.]+$/, "Yelp"],
];

/** What to call the site a review link goes to. */
export function placeName(link: string): string {
  const host = new URL(link).hostname.toLowerCase().replace(/^www\./, "");
  return PLACES.find(([at]) => at.test(host))?.[1] ?? host;
}

export const starText = (rating: number) => "★".repeat(rating) + "☆".repeat(5 - rating);

export interface Rating {
  /** Of all of them, hidden ones too. */
  average: number;
  count: number;
  /** Hidden by the owner, or waiting for them to look. */
  notShown: number;
  /** Shown ones without words. */
  starsOnly: number;
}
