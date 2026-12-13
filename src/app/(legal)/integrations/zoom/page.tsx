import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  alternates: { canonical: "/integrations/zoom" },
  title: "Zoom integration guide",
  description: "Connect Zoom to CalBuz, set up online appointments, find meeting links and remove access.",
};

export default function ZoomGuide() {
  return (
    <>
      <Link href="/support">← CalBuz support</Link>
      <h1 className="mt-5">Schedule Zoom meetings with CalBuz</h1>
      <p>
        Connect your Zoom account once and choose which services use it. CalBuz creates a
        separate meeting link for each confirmed Zoom booking.
      </p>
      <nav aria-label="Guide sections" className="mt-6 flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-line bg-surface p-4 text-sm">
        <a href="#connect">Connect</a>
        <a href="#book">Book and join</a>
        <a href="#troubleshooting">Troubleshoot</a>
        <a href="#disconnect">Disconnect</a>
      </nav>

      <h2 id="connect">Connect your Zoom account</h2>
      <p>
        You need a CalBuz business account and a Zoom account with permission to install apps.
        Your Zoom administrator may need to approve CalBuz first.
      </p>
      <ol className="list-decimal pl-6">
        <li>Sign in to CalBuz and open <Link href="/app/integrations">Integrations</Link>.</li>
        <li>Under <strong>Calendars and video</strong>, select <strong>Connect Zoom</strong>.</li>
        <li>
          Sign in to Zoom with the account that will host the meetings. Review the permissions
          to identify your account and create and delete meetings, then authorize CalBuz.
        </li>
        <li>Back in CalBuz, check that the Zoom card shows the correct connected account.</li>
      </ol>

      <h2 id="book">Book and join a meeting</h2>
      <ol className="list-decimal pl-6">
        <li>Open <Link href="/app/services">Scheduling</Link> and edit the service you want to offer online.</li>
        <li>Expand <strong>More options</strong>, set <strong>Location</strong> to <strong>Zoom</strong> and save.</li>
        <li>Share the service booking page. Your client picks a time, enters their details and confirms.</li>
      </ol>
      <p>
        Clients can select <strong>Join on Zoom</strong> on the booking confirmation.
        Hosts can find the meeting link in <Link href="/app/bookings">Bookings</Link>.
        When a booking is cancelled while Zoom is connected, CalBuz requests deletion of its Zoom meeting.
      </p>

      <h2 id="troubleshooting">Troubleshoot Zoom</h2>
      <h3>Zoom Marketplace shows an error</h3>
      <p>
        Check which Zoom account is signed in. If your organization restricts apps, ask your
        administrator about approval. During beta testing, access may also be limited to
        eligible accounts. If the error continues, <Link href="/support#contact">contact support</Link>.
      </p>
      <h3>A confirmed booking has no meeting link</h3>
      <p>
        Check that the service location is Zoom and the account is still connected in Integrations.
        Reconnect if prompted. For an imminent call, create a meeting in Zoom and send the
        link privately to your client.
      </p>

      <h2 id="disconnect">Disconnect Zoom</h2>
      <ol className="list-decimal pl-6">
        <li>
          In <Link href="/app/integrations">CalBuz Integrations</Link>, find your Zoom account,
          select <strong>Disconnect</strong> and confirm. The card should offer <strong>Connect Zoom</strong> again.
        </li>
        <li>
          To revoke permission in Zoom, sign in to the <a href="https://marketplace.zoom.us/">Zoom App Marketplace</a>.
          Open <strong>Manage → Added Apps</strong>, find CalBuz and select <strong>Remove</strong>. Confirm removal.
        </li>
      </ol>
      <p>
        Disconnecting deletes the CalBuz connection and its stored tokens. CalBuz can no longer
        create meetings through that connection. Existing bookings and their saved links remain.
        Review upcoming meetings in Zoom and change the location of affected services before
        accepting new bookings.
      </p>
      <p>
        Read the <Link href="/privacy">privacy policy</Link> or <Link href="/support#contact">request data deletion</Link>.
      </p>
    </>
  );
}
