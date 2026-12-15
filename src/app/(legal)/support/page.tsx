import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Video } from "lucide-react";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  alternates: { canonical: "/support" },
  title: "Support",
  description: "Get help with CalBuz bookings, Zoom meetings and account access.",
};

export default function SupportPage() {
  return (
    <>
      <h1>CalBuz support</h1>
      <p>Find your meeting link, change an appointment or get help with your account.</p>
      <nav aria-label="Help topics" className="mt-7 grid gap-4 sm:grid-cols-2">
        <a href="#bookings" className="rounded-2xl border border-line bg-surface p-5 hover:border-brand">
          <CalendarDays aria-hidden className="mb-4" />
          Manage a booking →
        </a>
        <Link href="/integrations/zoom" className="rounded-2xl border border-line bg-surface p-5 hover:border-brand">
          <Video aria-hidden className="mb-4" />
          Set up Zoom →
        </Link>
      </nav>

      <h2 id="bookings">Booking questions</h2>
      <h3>How do I change or cancel an appointment?</h3>
      <p>
        Open your original booking confirmation. Use the cancellation option if available, or
        contact the business to request a different time. The business sets its own cancellation
        deadlines and handles refunds for appointments.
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

      <h2 id="contact">Contact support</h2>
      {LEGAL.contactEmail ? (
        <p>
          Email <a className="break-all" href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>{" "}
          for account, technical or <Link href="/privacy">privacy</Link> requests.
        </p>
      ) : (
        <p>Direct email support is currently unavailable. For an upcoming appointment, contact the business you booked with.</p>
      )}
      <p>
        When reporting a problem, include the steps you took, the error message and your browser.
        Leave out passwords, payment details, private booking links and customer information.
      </p>
    </>
  );
}
