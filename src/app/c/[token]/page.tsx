import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AtSign, CalendarCheck, Mail } from "lucide-react";
import { BookingThemeFooter } from "@/components/booking-footer";
import { Brand, BusinessHeader } from "@/components/business-header";
import { SubmitButton } from "@/components/submit-button";
import { scopeLabel } from "@/lib/booking-copies";
import { clientMetadata } from "@/server/client-metadata";
import { copyByToken, scopeNames } from "@/server/copies";
import { answer } from "./actions";

const title = "Copies of booking emails";

export async function generateMetadata({ params }: PageProps<"/c/[token]">): Promise<Metadata> {
  const data = await copyByToken((await params).token);
  const robots = { index: false };
  return data ? clientMetadata(data.business, { title, description: `Copies of ${data.business.name}’s booking emails.`, robots }) : { title, robots };
}

/** Where a colleague says yes or no to copies of a business's booking emails, and stops them later. */
async function CopiesPage({ params }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const data = await copyByToken(token);
  if (!data) notFound();
  const { copy, business } = data;
  const { services, staff } = await scopeNames(business.id);
  const { status } = copy;
  return (
    <Brand business={business}>
      <BusinessHeader business={business} compact />
      <h1 className="mt-6 text-2xl font-bold tracking-[-0.02em] skin-title">
        {status === "asked" ? "Would you like copies of booking emails?" : status === "on" ? "You get copies of booking emails" : "You don’t get these emails"}
      </h1>
      <p className="mt-2 text-[15px] text-muted">
        {status === "stopped"
          ? `${business.name} can’t ask you again. If you change your mind, you can start the copies here.`
          : `${business.name} ${status === "on" ? "sends" : "would like to send"} you a copy of the emails it gets about bookings.`}
      </p>
      <ul className="mt-5 space-y-2.5 text-[15px] font-semibold" data-testid="copy-details">
        <li className="flex items-start gap-3"><Mail size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden /> New bookings, changes, cancellations and payments</li>
        <li className="flex items-start gap-3"><CalendarCheck size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden /> {scopeLabel(copy, services, staff)}</li>
        <li className="flex items-start gap-3"><AtSign size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden /> <span className="min-w-0 wrap-anywhere">{copy.email}</span></li>
      </ul>
      <div className="mt-6 flex flex-wrap gap-3">
        {status === "on" ? null : (
          <form action={answer.bind(null, copy.token, true)}><SubmitButton className="btn-primary">Yes, send me copies</SubmitButton></form>
        )}
        {status === "stopped" ? null : (
          <form action={answer.bind(null, copy.token, false)}><SubmitButton className="btn-secondary">{status === "on" ? "Stop these emails" : "No, thanks"}</SubmitButton></form>
        )}
      </div>
      {status === "stopped" ? null : (
        <p className="mt-6 border-t border-line pt-5 text-sm text-muted">
          The emails hold clients’ names, contact details and answers, so please keep them private.
          {status === "asked" ? " You can stop them at any time." : ""}
        </p>
      )}
    </Brand>
  );
}

export default function CopiesAnswerPage(props: PageProps<"/c/[token]">) {
  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <CopiesPage {...props} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
