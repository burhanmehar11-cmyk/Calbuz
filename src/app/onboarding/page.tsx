import type { Metadata } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { requireUser } from "@/server/auth";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { Logo } from "@/components/logo";
import { allTimeZones, countryOptions, isCountryCode } from "@/lib/countries";
import { examplePhone } from "@/lib/phone";
import { BusinessForm } from "./business-form";

export const metadata: Metadata = { title: "Set up your business" };

async function Gate() {
  const user = await requireUser();
  const existing = await db.query.businesses.findFirst({ where: eq(businesses.ownerId, user.id) });
  if (existing) redirect("/app");
  // Hosting platforms pass the visitor's country; otherwise the browser guesses.
  const h = await headers();
  const fromHeader = (h.get("x-vercel-ip-country") ?? h.get("cf-ipcountry") ?? "").toUpperCase();
  const countries = countryOptions();
  const examples = Object.fromEntries(countries.map((c) => [c.code, examplePhone(c.code)]));
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Welcome, {user.name.split(" ")[0]}!</h1>
      <p className="mb-6 text-muted">Tell us about your business. You can change all of this later.</p>
      <p className="mb-5 rounded-xl bg-tint p-3 text-sm font-bold" data-testid="onboarding-trial">Your free month of Pro starts when you finish setup. No card needed.</p>
      <BusinessForm
        countries={countries}
        zones={allTimeZones()}
        examples={examples}
        initialCountry={isCountryCode(fromHeader) ? fromHeader : null}
      />
    </>
  );
}

export default function OnboardingPage() {
  return (
    <div className="flex min-h-screen flex-col items-center px-5 py-10">
      <CalbuzExtras />
      <div className="mb-8"><Logo size={34} /></div>
      <div className="card w-full max-w-md p-6 sm:p-8">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Gate />
        </Suspense>
      </div>
    </div>
  );
}
