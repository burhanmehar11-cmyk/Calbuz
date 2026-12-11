import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { totpUri } from "@/lib/totp";
import { getStaffContext, mfaKeyConfigured, openSecret } from "@/server/staff";
import { GateShell } from "../../gate-shell";
import { confirmEnrolment, startEnrolment } from "../actions";
import { CodeForm } from "../code-form";

export const metadata: Metadata = { title: "Set up MFA · CalBuz admin", robots: { index: false } };

async function Setup() {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/admin");
  if (!("staff" in ctx)) notFound();
  if (ctx.staff.totpSecret) redirect("/admin/mfa");

  if (!mfaKeyConfigured()) {
    return (
      <GateShell title="MFA isn't configured">
        <p className="text-muted">
          Staff access needs an authenticator app, and the server needs a key to store its secret safely. Add an
          environment variable <code className="font-mono text-ink">STAFF_MFA_KEY</code> with 32 or more random
          characters, redeploy, then reload this page.
        </p>
      </GateShell>
    );
  }

  if (!ctx.staff.totpPendingSecret) {
    return (
      <GateShell title="Set up two-step verification">
        <p className="mb-5 text-muted">
          The admin console needs a code from an authenticator app (Google Authenticator, 1Password, Authy…) each time you sign in.
        </p>
        <form action={startEnrolment}>
          <button className="btn-primary w-full">Start setup</button>
        </form>
      </GateShell>
    );
  }

  const secret = openSecret(ctx.staff.totpPendingSecret);
  const uri = totpUri(secret, ctx.user.email);
  const svg = await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return (
    <GateShell title="Scan with your authenticator app">
      <div
        className="mx-auto mb-4 size-48 rounded-[12px] bg-white p-2"
        role="img"
        aria-label="QR code for your authenticator app"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <p className="text-sm text-muted">Can&rsquo;t scan? Enter this key instead:</p>
      <p className="mb-5 break-all font-mono text-[15px] tracking-wider text-ink" data-testid="totp-secret">
        {secret.match(/.{1,4}/g)?.join(" ")}
      </p>
      <CodeForm action={confirmEnrolment} label="Confirm and continue" />
    </GateShell>
  );
}

export default function MfaSetupPage() {
  return (
    <Suspense fallback={null}>
      <Setup />
    </Suspense>
  );
}
