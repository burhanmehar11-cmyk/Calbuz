import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { platformStaff } from "@/db/schema";
import { maskEmail } from "@/lib/mask";
import { getCurrentUser } from "@/server/auth";
import { GateShell } from "../gate-shell";
import { bootstrapEnabled } from "@/server/admin/bootstrap";
import { ClaimForm } from "./claim-form";

export const metadata: Metadata = { title: "Owner setup · CalBuz admin", robots: { index: false } };

async function Bootstrap() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin/bootstrap");
  // Closed (and invisible) unless the token is set and no owner exists yet.
  if (!bootstrapEnabled()) notFound();
  const owner = await db.query.platformStaff.findFirst({
    where: and(eq(platformStaff.role, "owner"), isNull(platformStaff.revokedAt)),
  });
  if (owner) notFound();

  return (
    <GateShell title="Claim platform owner access">
      {user.googleId ? (
        <>
          <p className="mb-5 text-muted">
            Signed in as <span className="font-mono text-ink">{maskEmail(user.email)}</span>. Enter the{" "}
            <code className="font-mono text-ink">ADMIN_BOOTSTRAP_TOKEN</code> from your server settings. This works once:
            after an owner exists, this page closes.
          </p>
          <ClaimForm />
        </>
      ) : (
        <p className="text-muted">
          Owner access needs a verified email. Log out, then sign in with <strong className="text-ink">Continue with Google</strong> and
          come back to this page.
        </p>
      )}
    </GateShell>
  );
}

export default function BootstrapPage() {
  return (
    <Suspense fallback={null}>
      <Bootstrap />
    </Suspense>
  );
}
