"use client";

import { useSearchParams } from "next/navigation";
import { FormError } from "@/components/form-error";

const MESSAGES: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled. Try again, or use your email below.",
  google_expired: "That sign-in took too long or was opened in another tab. Please try again.",
  google_failed: "We couldn't sign you in with Google. Please try again.",
  google_off: "Google sign-in isn't set up yet. Use your email below.",
};

export function OAuthError() {
  const code = useSearchParams().get("error");
  const message = code ? MESSAGES[code] : undefined;
  return message ? (
    <div className="mb-4">
      <FormError message={message} />
    </div>
  ) : null;
}
