import { createHash, randomInt, timingSafeEqual } from "node:crypto";

/** How long an emailed code or link works, and how often one may be asked for or guessed. Pure rules, no I/O. */

export const CODE_MINUTES = 30;
/** Tries per code. A new code starts again; with CODES_PER_SIGNUP that leaves a guess about 1 in 25,000. */
export const CODE_TRIES = 8;
export const CODES_PER_SIGNUP = 5;
export const CODE_GAP_SECONDS = 30;
/** Codes an hour: to one address, and for one visitor (an office or classroom shares one). */
export const CODES_PER_ADDRESS = 6;
export const CODES_PER_VISITOR = 30;

export { RESET_MINUTES } from "./reset-minutes";
/** Password links an hour: per account, and for one visitor. */
export const RESETS_PER_ACCOUNT = 4;
export const RESETS_PER_VISITOR = 20;

/** Wrong passwords in a row before the account waits. */
export const PASSWORD_TRIES = 10;
export const PASSWORD_WAIT_MINUTES = 15;

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
/** What people paste: "123 456" or "123-456" is the same code. */
export const cleanCode = (typed: string) => typed.replace(/[^0-9]/g, "");
/** Tied to the sign-up it was sent for. */
export const codeHash = (signupId: string, code: string) => createHash("sha256").update(`${signupId}:${code}`).digest("hex");

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Newest first: are the last PASSWORD_TRIES logins all wrong? One right one, or a new password, starts again. */
export const locked = (recent: { result: string }[]) =>
  recent.length >= PASSWORD_TRIES && recent.slice(0, PASSWORD_TRIES).every((r) => r.result === "failed");
