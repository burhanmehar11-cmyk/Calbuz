/** Online meeting providers: labels and fixed-link checks. */

export const MEET_LINK = /^https:\/\/meet\.google\.com\/[a-zA-Z0-9_-]+[/?#]?\S*$/;
export const TEAMS_LINK = /^https:\/\/teams\.(microsoft|live)\.com\/\S+$/;

/** A fixed link the business pasted for a Meet or Teams service, kept as the booking's meeting. */
export function fixedMeeting(kind: string, detail: string | null | undefined): { meetingUrl: string; meetingProvider: string } | null {
  if (!detail) return null;
  if (kind === "google_meet" && MEET_LINK.test(detail)) return { meetingUrl: detail, meetingProvider: "google_meet" };
  if (kind === "teams" && TEAMS_LINK.test(detail)) return { meetingUrl: detail, meetingProvider: "teams" };
  return null;
}

export function meetingLabel(provider: string | null | undefined, short = false): string {
  if (provider === "zoom") return "Zoom";
  if (provider === "teams") return short ? "Teams" : "Microsoft Teams";
  return short ? "Meet" : "Google Meet";
}
