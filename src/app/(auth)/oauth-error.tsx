"use client";

import { useSearchParams } from "next/navigation";
import { FormError } from "@/components/form-error";

const MESSAGES: Record<string, string> = {
  suspended: "Your workspace is suspended. Contact CalBuz support for a review.",
  google_cancelled: "Google sign-in was cancelled. Try again, or use your email below.",
  google_expired: "That sign-in took too long or was opened in another tab. Please try again.",
  google_failed: "We couldn't sign you in with Google. Please try again.",
  google_off: "Google sign-in isn't set up yet. Use your email below.",
};

export function OAuthError() {
  const params = useSearchParams();
  const code = params.get("error");
  const message = code ? MESSAGES[code] : undefined;
  // A short code for the step that failed, e.g. token_invalid_client.
  const detail = params.get("code")?.replace(/[^a-z0-9_]/gi, "").slice(0, 60);
  return message ? (
    <div className="mb-4">
      <FormError message={detail ? `${message} (Error code: ${detail})` : message} />
    </div>
  ) : null;
}
