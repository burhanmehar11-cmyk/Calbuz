"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TRIAL_NEXT, trialAuthPath } from "@/lib/trial";

export function TrialBanner({ page }: { page: "login" | "signup" }) {
  const next = useSearchParams().get("next");
  if (next && next !== TRIAL_NEXT) return null;
  return (
    <div className="mb-5 rounded-2xl bg-tint p-4 text-center text-sm">
      {next === TRIAL_NEXT ? (
        <>
          <p className="font-bold text-brand">Your free month of Pro</p>
          <p className="mt-1">
            Your trial starts when you sign in or finish setting up a new workspace. One trial per Free workspace. No
            card needed. You return to Free unless you subscribe.
          </p>
          <Link className="mt-2 inline-block font-semibold underline" href={`/${page}`}>
            Continue without a trial
          </Link>
        </>
      ) : (
        <>
          <Link className="font-bold text-brand hover:underline" href={trialAuthPath(page)}>
            Try Pro free for 1 month →
          </Link>
          <p className="mt-1 text-muted">{page === "signup" ? "Every new account gets a free month of Pro. " : ""}No credit card required. One trial per workspace.</p>
        </>
      )}
    </div>
  );
}
