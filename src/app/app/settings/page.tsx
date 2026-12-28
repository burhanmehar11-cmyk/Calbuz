import { displayPlan } from "@/lib/access";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Download } from "lucide-react";
import { PageSkeleton } from "@/components/page-header";
import { allCurrencies, allTimeZones, countryOptions } from "@/lib/countries";
import { formatPhone } from "@/lib/phone";
import { minutesToInputValue } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { LoginCard } from "./login-card";
import { LogoForm } from "./logo-form";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Settings" };

async function Profile() {
  const { business: b, user } = await requireBusiness();
  return (
    <>
      <LogoForm logoId={b.logoId} name={b.name} />
      <ProfileForm
        plan={displayPlan(b)}
        countries={countryOptions().map(({ code, name }) => ({ code, name }))}
        zones={allTimeZones()}
        currencies={allCurrencies()}
        initial={{
          name: b.name,
          description: b.description ?? "",
          whatsapp: b.whatsappNumber ? formatPhone(b.whatsappNumber) : "",
          address: b.address ?? "",
          mapsUrl: b.mapsUrl ?? "",
          paymentInstructions: b.paymentInstructions ?? "",
          defaultLanguage: b.defaultLanguage,
          country: b.country,
          timezone: b.timezone,
          currency: b.currency,
          contactMode: b.contactMode,
          minNoticeHours: b.minNoticeMinutes / 60,
          bookingWindowDays: b.bookingWindowDays,
          slotIncrementMinutes: b.slotIncrementMinutes,
          allowPayAtVisit: b.allowPayAtVisit,
          fridayBreakEnabled: b.fridayBreakEnabled,
          fridayBreakStart: minutesToInputValue(b.fridayBreakStart),
          fridayBreakEnd: minutesToInputValue(b.fridayBreakEnd),
          clinicQueueEnabled: b.clinicQueueEnabled,
          clientCanCancel: b.clientCanCancel,
          clientCanReschedule: b.clientCanReschedule,
          cancelNoticeMinutes: b.cancelNoticeMinutes,
          rescheduleNoticeMinutes: b.rescheduleNoticeMinutes,
          maxReschedules: b.maxReschedules,
          policyText: b.policyText ?? "",
        }}
      />
      <LoginCard email={user.email} password={!!user.passwordHash} google={!!user.googleId} />
      <section className="card mt-6 flex flex-wrap items-center justify-between gap-4 p-5" data-testid="data-export">
        <div className="min-w-60 flex-1">
          <h2 className="font-bold">Your data</h2>
          <p className="text-sm text-muted">
            Download everything in this workspace (services, hours, clients, bookings and members) as one file. To close your account
            and delete your data, contact support.
          </p>
        </div>
        <a href="/app/settings/export" className="btn-secondary btn-sm" download>
          <Download size={15} /> Download all data
        </a>
      </section>
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Profile />
    </Suspense>
  );
}
