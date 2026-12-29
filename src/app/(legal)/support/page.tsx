import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, CalendarDays, Mail, Video } from "lucide-react";
import { Contact } from "../contact";

export const metadata: Metadata = {
  alternates: { canonical: "/support" },
  title: "Support",
  description: "How to reach CalBuz support, when we answer, and help with bookings, Zoom meetings and account access.",
};

export default function SupportPage() {
  return (
    <>
      <h1>CalBuz support</h1>
      <p>Find your meeting link, change an appointment or get help with your account.</p>
      <nav aria-label="Help topics" className="mt-7 grid gap-4 sm:grid-cols-2">
        <a href="#contact" className="rounded-2xl border border-line bg-surface p-5 hover:border-brand">
          <Mail aria-hidden className="mb-4" />
          Contact support →
        </a>
        <Link href="/help" className="rounded-2xl border border-line bg-surface p-5 hover:border-brand">
          <BookOpen aria-hidden className="mb-4" />
          Help centre and guides →
        </Link>
        <a href="#bookings" className="rounded-2xl border border-line bg-surface p-5 hover:border-brand">
          <CalendarDays aria-hidden className="mb-4" />
          Manage a booking →
        </a>
        <Link href="/integrations/zoom" className="rounded-2xl border border-line bg-surface p-5 hover:border-brand">
          <Video aria-hidden className="mb-4" />
          Set up Zoom →
        </Link>
      </nav>

      <h2 id="contact">Contact support</h2>
      <dl className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface px-5 [&_dt]:font-bold [&>div]:grid [&>div]:gap-x-6 [&>div]:py-4 sm:[&>div]:grid-cols-[11rem_1fr]" data-testid="support-facts">
        <div>
          <dt>Email</dt>
          <dd><Contact />, for account, technical or <Link href="/privacy">privacy</Link> requests</dd>
        </div>
        <div>
          <dt>Support form</dt>
          <dd><Link href="/app/support?contact=1">Send a request from your dashboard</Link>. Sign in first if asked. You can follow it there, and we email you our answer.</dd>
        </div>
        <div>
          <dt>Support hours</dt>
          <dd>Monday to Friday. You can write to us at any time.</dd>
        </div>
        <div>
          <dt>First response</dt>
          <dd>Usually within one working day. A real person reads every message, and we answer weekend messages from Monday.</dd>
        </div>
        <div>
          <dt>Help centre</dt>
          <dd><Link href="/help">Instant answers and guides</Link>, open day and night, and the <Link href="/integrations/zoom">Zoom guide</Link></dd>
        </div>
      </dl>
      <p>
        When reporting a problem, include the steps you took, the error message and your browser.
        Leave out passwords, payment details, private booking links and customer information.
      </p>

      <h2 id="bookings">Booking questions</h2>
      <h3>How do I change or cancel an appointment?</h3>
      <p>
        Open your booking confirmation. You can pick another time or cancel there, if the business
        allows it. Otherwise contact the business. It sets its own deadlines and handles refunds
        for appointments.
      </p>
      <h3>Where is my meeting link?</h3>
      <p>
        Open the confirmed booking and select <strong>Join on Zoom</strong>. If the button is
        missing, check that the service is a Zoom call and ask the host for the link.
        Keep your confirmation page private because it can also let you manage the booking.
      </p>

      <h2>Help for business owners</h2>
      <p>
        <Link href="/login">Sign in</Link> using the same method you used to create your account.
        For missing meeting links or connection errors, follow the{" "}
        <Link href="/integrations/zoom#troubleshooting">Zoom troubleshooting steps</Link>.
        You can also <Link href="/integrations/zoom#disconnect">disconnect Zoom</Link> at any time.
      </p>
    </>
  );
}
