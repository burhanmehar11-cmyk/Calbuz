import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getStaffContext, mfaFresh } from "@/server/staff";
import { GateShell } from "../gate-shell";
import { verifyCode } from "./actions";
import { CodeForm } from "./code-form";

export const metadata: Metadata = { title: "Verify · CalBuz admin", robots: { index: false } };

async function Verify() {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/admin");
  if (!("staff" in ctx)) notFound();
  if (!ctx.staff.totpSecret) redirect("/admin/mfa/setup");
  // Already verified in this session (or just now, in a race with the redirect): go on.
  if (mfaFresh(ctx.mfaVerifiedAt)) redirect("/admin");
  return (
    <GateShell title="Enter your authenticator code">
      <p className="mb-5 text-muted">Open your authenticator app and enter the 6-digit code for CalBuz Admin.</p>
      <CodeForm action={verifyCode} label="Verify" />
    </GateShell>
  );
}

export default function MfaPage() {
  return (
    <Suspense fallback={null}>
      <Verify />
    </Suspense>
  );
}
