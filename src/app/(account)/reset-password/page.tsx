import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { currentReset } from "@/server/account-access";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: { absolute: "Set a new password · CalBuz" }, robots: { index: false } };

async function Reset() {
  const reset = await currentReset();
  if (!reset)
    return (
      <div className="mt-2 space-y-5 text-center">
        <p className="text-muted">This link has been used already, or it&rsquo;s too old. Ask for a new one and open the latest email.</p>
        <Link href="/forgot-password" className="btn-primary w-full">Send me a new link</Link>
      </div>
    );
  return <ResetForm email={reset.user.email} />;
}

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-center text-2xl font-bold tracking-[-0.03em]">Set a new password</h1>
      <Suspense fallback={<div className="h-64" />}>
        <Reset />
      </Suspense>
    </>
  );
}
