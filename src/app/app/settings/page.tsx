import { displayPlan } from "@/lib/access";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-header";
import { allCurrencies, allTimeZones, countryOptions } from "@/lib/countries";
import { formatPhone } from "@/lib/phone";
import { minutesToInputValue } from "@/lib/time";
import { requireBusiness } from "@/server/auth";
import { LogoForm } from "./logo-form";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Settings" };

async function Profile() {
  const { business: b } = await requireBusiness();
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
