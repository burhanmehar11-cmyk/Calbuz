import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { Contact } from "../contact";

export const metadata: Metadata = {
  alternates: { canonical: "/privacy" },
  title: "Privacy policy",
  description: "What CalBuz collects, why, who it is shared with and the choices you have.",
};

export default function PrivacyPage() {
  return (
    <article>
      <h1>Privacy policy</h1>
      <p className="text-muted">Last updated 28 December 2026</p>

      <p>
        CalBuz is an online booking service. Businesses (&ldquo;owners&rdquo;) use it to publish a booking page, and
        their clients book appointments through that page. This policy explains what we collect, why, who we share it
        with and the choices you have. Questions: <Contact />.
      </p>

      <h2>Who is responsible for your data</h2>
      <ul>
        <li>
          <strong>Owner accounts:</strong> {LEGAL.legalName}, which provides CalBuz, is responsible for the account
          details owners give us.
        </li>
        <li>
          <strong>Client bookings:</strong> the business you book with decides what it asks for and how it uses your
          booking. CalBuz stores and processes it for that business. For questions about a booking, contact the
          business first; you can also contact us.
        </li>
      </ul>

      <h2>What we collect</h2>
      <h3>When an owner creates an account</h3>
      <ul>
        <li>If you upload a business logo, we resize it for display on public booking pages. You can replace or remove it in Business settings.</li>
        <li>We record the campaign source or referring website, when available, to understand how people discover CalBuz. We keep this label with your account.</li>
        <li>We use IP addresses from successful sign-ins to identify shared networks and investigate abuse. Only platform owners can review these matches. A shared connection alone does not establish account misuse.</li>
        <li>Name, email address and a password (stored only as a salted scrypt hash, never in plain text).</li>
        <li>
          When you sign up with a password, we email you a code to check that the address is yours. If you never type
          it, no account is made, and we delete what you entered within 3 days.
        </li>
        <li>
          If you choose <strong>Continue with Google</strong>: your name, email address, whether Google has verified
          that email, and your Google account ID. We ask Google only for the basic <code>openid</code>,{" "}
          <code>email</code> and <code>profile</code> permissions to sign you in. We do not receive your Google
          password, and signing in does not give us access to your Gmail, Calendar, Drive, contacts or any other Google
          data.
        </li>
        <li>
          If you <strong>connect a calendar or Zoom</strong> in Integrations (each is optional and separate from
          signing in): the account&rsquo;s email and access tokens, stored encrypted. With Google Calendar or Outlook
          we read the start and end of events to find when you are busy (not their titles or details), and add,
          change or remove events for bookings made in CalBuz. With Zoom we create a meeting for each booking, or
          class, of a Zoom service.
        </li>
        <li>
          If you <strong>turn on notifications</strong> on a phone or computer: the address its browser gives us for sending them there, the
          keys to encrypt them with, and the kind of device (for example &ldquo;iPhone&rdquo;). We delete these when you turn notifications
          off or log out on that device.
        </li>
        <li>
          If you <strong>add ways to get paid</strong>: the payment links, wallet numbers or bank details you choose
          to show your clients.
        </li>
        <li>
          If you buy a <strong>paid plan</strong>: Paddle, our reseller, collects your payment and billing details. We
          receive your plan, billing country and the status of your subscription, never your card details.
        </li>
        <li>
          Business details you enter: business name, booking link, country, time zone, currency, address, WhatsApp
          number, services, prices, opening hours, holidays, staff names and message templates.
        </li>
        <li>
          If you <strong>set commission</strong> for your team: each person&rsquo;s rate and the day it counts from. We work out what they earn
          from their visits. You see it, and so does the person it&rsquo;s about if you turn that on.
        </li>
        <li>
          If you <strong>send colleagues a copy of your booking emails</strong>: their email addresses, whether they said yes, and which
          bookings the copies are for. We send them nothing but the question until they say yes, and they can stop at any time. If someone
          says no we keep their address, so that they aren&rsquo;t asked again.
        </li>
      </ul>
      <h3>When a client books</h3>
      <ul>
        <li>Name, and a phone number and/or email address (depending on what the business asks for).</li>
        <li>The service, date, time, staff member, your time zone, notes, and answers to the business&rsquo;s questions.</li>
        <li>Booking status, attendance (for example arrived or no-show) and payment status recorded by the business.</li>
        <li>
          If you join a business&rsquo;s waiting list: your name, email address, phone number if you give one, and the days that suit you, so
          that we can email you when a time opens. When you leave the list we delete your details from it, and otherwise 60 days after the
          last day you asked for. For two days we also keep a code made from your IP address, to limit misuse.
        </li>
        <li>
          If you review a visit: your stars, what you write and the name you choose to show with it. They appear on the business&rsquo;s
          public booking page, unless the business hides them. You can change a review for 90 days after the visit, and delete it at any
          time, from the private link to your booking.
        </li>
        <li>
          If you order a gift card: your name and email address, and, if you give them, the name and email address of the person
          it&rsquo;s for and your message to them. We email the card to that person when it&rsquo;s paid and you gave us their address. The
          business sees all of this. We delete the details of an order that isn&rsquo;t paid when the business removes it, or after 30 days
          unless you told the business that you paid. For a day we also keep a code made from your IP address, to limit misuse.
        </li>
        <li>
          If there&rsquo;s an invoice for your booking, or you ask for one: the name, address and tax number that you or the business put on
          it. The business sees it, and so does anyone who has the invoice&rsquo;s private link.
        </li>
        <li>
          If you tell the business you paid it directly: the method, an optional transaction ID and an optional
          screenshot of the payment, which only that business can see.
        </li>
      </ul>
      <h3>Stored on your device</h3>
      <ul>
        <li>
          <code>calbuz_source</code> remembers a campaign label or referring domain for up to 30 days and is cleared at sign-in. It does not store the full referring URL.
        </li>
        <li>
          <code>calbuz_session</code>: a cookie that keeps an owner signed in until they log out (it is renewed while they use CalBuz, and ends after 400 days without a visit). Only a hash of it is
          stored on our side.
        </li>
        <li>
          <code>calbuz_google_oauth</code>: a short-lived cookie (10 minutes) that protects Google sign-in against
          forgery.
        </li>
        <li>
          <code>calbuz_signup</code> (one day) and <code>calbuz_reset</code> (one hour): tie a sign-up code or a new password
          link to the browser that asked for it.
        </li>
        <li>
          <code>calbuz_lang</code> (one year): the language a visitor chose on a business&rsquo;s booking pages. It holds only the
          language.
        </li>
        <li>
          <code>calbuz_nav</code> (one year): which parts of the dashboard&rsquo;s menu an owner left open.
        </li>
        <li>
          <code>theme</code>: your light or dark mode choice, kept in your browser&rsquo;s local storage.
        </li>
        <li>
          If an owner installs the app or turns on notifications: a small script that shows notifications, a page to show without a
          connection, and a note of whose notifications the device shows. No bookings or client details are kept on the device.
        </li>
        <li>
          <code>_clck</code>, <code>_clsk</code> and related cookies from Microsoft Clarity, which we use to see how
          visitors use our website (see below). They last up to one year.
        </li>
      </ul>
      <h3>Website analytics (Microsoft Clarity)</h3>
      <p>
        We use Microsoft Clarity to understand how people use CalBuz, for example where they click, how far they
        scroll and where they get stuck, so we can improve the product. Clarity records page interactions and
        technical details such as device, browser and approximate location. Text you type into forms is masked. Clarity
        does not run in the owner dashboard, on staff schedules or on a client&apos;s private pages, such as their booking,
        so client details and calendar data are not recorded. Microsoft processes this data under its{" "}
        <a href="https://privacy.microsoft.com/privacystatement" rel="noopener noreferrer">
          privacy statement
        </a>
        . We do not use advertising cookies.
      </p>
      <h3>AI features</h3>
      <p>Two optional features on paid plans use AI from Anthropic, a company in the United States:</p>
      <ul>
        <li>
          <strong>The AI assistant on a booking page</strong>, if the business has turned it on. When you ask it something, we send Anthropic
          your messages in that chat and what the business has published: its services, prices, opening hours, address, policies and its notes
          for the assistant. We do not send bookings, client records or anything from a connected calendar. When you ask for a time, CalBuz
          checks the calendar itself and does not tell the AI what it found.
        </li>
        <li>
          <strong>Write with AI</strong> for owners. When you ask for a draft, we send the service&rsquo;s details and the notes you type.
        </li>
      </ul>
      <p>
        We do not keep these chats: yours stays in your browser until you leave the page. We keep a count of requests and, for up to three
        days, a code made from your IP address that we use only to limit how many questions one visitor can ask. The code changes every day
        and does not contain the address. Anthropic&rsquo;s{" "}
        <a href="https://www.anthropic.com/legal/commercial-terms" rel="noopener noreferrer">
          terms
        </a>{" "}
        do not let it train its models on what we send. It normally{" "}
        <a href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data" rel="noopener noreferrer">
          deletes it within 30 days
        </a>
        , and can keep it longer to look into misuse or when the law requires it. Please don&rsquo;t type health, payment or other private
        details into the assistant.
      </p>

      <h2>How we use it</h2>
      <ul>
        <li>To create and secure accounts and sign owners in.</li>
        <li>To show booking pages, take bookings and prevent double bookings.</li>
        <li>To send booking confirmations, calendar invites and reminders by email, when the business has email set up.</li>
        <li>
          To prepare WhatsApp messages. CalBuz does not send WhatsApp messages itself: it opens WhatsApp on the
          owner&rsquo;s or client&rsquo;s own device with the message filled in, and they choose whether to send it.
        </li>
        <li>To show owners their bookings, clients, reminders, exports and statistics.</li>
        <li>To keep the service working and secure, and to answer support requests.</li>
      </ul>
      <p>We do not sell personal data, and we do not use it for advertising.</p>

      <h2>Google user data</h2>
      <p>
        Information received from Google APIs is used only to sign you in to CalBuz and to create or link your CalBuz
        account (your name and email become your account name and login email, and your Google account ID lets us
        recognise you next time) and, if you connect Google Calendar, to check when you are busy and keep your
        bookings in your calendar. We do not transfer it to others except as needed to run CalBuz (see the service
        providers below), as required by law, or as part of a merger or sale of the service with notice to you. We do
        not use it for advertising and do not let humans read it except with your permission, for security, or as
        required by law. CalBuz&rsquo;s use of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. You can remove CalBuz&rsquo;s access at any time in your{" "}
        <a href="https://myaccount.google.com/connections" rel="noopener noreferrer">
          Google Account settings
        </a>
        .
      </p>
      <p>
        The use of raw or derived user data received from Google Workspace APIs will adhere to the Google User Data
        Policy, including the Limited Use requirements.
      </p>
      <h3>Google Calendar scopes</h3>
      <ul>
        <li>
          <code>calendar.readonly</code>: used only to read the start and end times of events (free/busy) so that
          times when you are busy are not offered on your booking page. We do not read or store event titles,
          descriptions, attendees or locations.
        </li>
        <li>
          <code>calendar.events</code>: used only to add an event (with a Google Meet link, if you choose) for each
          booking made in CalBuz, and to change or remove that event when the booking is rescheduled or cancelled.
          The only Google data we store is the ID of the events CalBuz created.
        </li>
      </ul>
      <h3>Artificial intelligence and machine learning</h3>
      <p>
        CalBuz does not use artificial intelligence or machine learning models to process Google user data. We do
        not send data received from Google APIs to any third-party AI or machine learning provider, and we do not use
        it, raw or derived, to develop, improve or train generalized or non-personalized AI or machine learning
        models, whether our own or anyone else&rsquo;s. The AI features described above never receive it.
      </p>
      <p>
        A business can optionally connect its own AI assistant to CalBuz (through our MCP connection). That
        connection can only see the business&rsquo;s services, the open booking times that are already shown
        publicly on its booking page, and its CalBuz bookings. It never receives Google Calendar events, their
        times or details, or any other data received from Google APIs.
      </p>

      <h2>Who we share it with</h2>
      <ul>
        <li>
          <strong>The business you book with</strong> sees your booking and the details you entered, and so do the colleagues it has chosen
          to get a copy of its booking emails.
        </li>
        <li>
          <strong>Service providers</strong> that run CalBuz for us: our hosting provider (Vercel), our database host,
          and, if email is set up, the email delivery provider. They process data only to provide their service.
        </li>
        <li>
          <strong>Google, Microsoft and Zoom</strong>, only when you choose to sign in with Google or connect a
          calendar or Zoom: they receive the booking details needed for the calendar event or meeting.
        </li>
        <li>
          <strong>Microsoft</strong>, which runs Clarity, our website analytics tool, as described above.
        </li>
        <li>
          <strong>Apple, Google, Mozilla or Microsoft</strong>, only when an owner turns on notifications: the company behind their browser
          delivers them. They say what happened, for example a client&rsquo;s name, the service and the time, and are encrypted so that only
          the owner&rsquo;s device can read them.
        </li>
        <li>
          <strong>Anthropic</strong>, which runs the AI behind the booking page assistant and Write with AI, only when someone uses them, as
          described above.
        </li>
        <li>
          <strong>Paddle</strong> (Paddle.com Market Ltd), our reseller and Merchant of Record, when you buy or manage
          a paid plan. Paddle&rsquo;s{" "}
          <a href="https://www.paddle.com/legal/privacy" rel="noopener noreferrer">
            privacy notice
          </a>{" "}
          covers the payment details it collects.
        </li>
        <li>
          <strong>Stripe or PayPal</strong>, only if a business connects one: clients who pay online pay the business
          through that provider.
        </li>
        <li>
          <strong>Authorities</strong>, when the law requires it.
        </li>
      </ul>

      <h2>How long we keep it</h2>
      <ul>
        <li>Account and business data: while the account exists.</li>
        <li>Bookings and client records: while the business&rsquo;s account exists, unless the business deletes them sooner.</li>
        <li>Invoices: while the business&rsquo;s account exists, also when the booking or client they were for is deleted.</li>
        <li>Sign-in IP addresses are visible for up to 30 days after the last use per account and removed at the next daily cleanup.</li>
        <li>Sign-in sessions: until you log out, or 400 days after your last visit.</li>
      </ul>
      <p>When an account is deleted, its business, services, bookings and client records are deleted with it.</p>

      <h2>Your choices and rights</h2>
      <p>
        You can ask to see, correct, export or delete your personal data, or object to how it is used. Owners can
        change most details in their dashboard. To delete an account or a client record, or for any other request,
        contact <Contact />. If you booked with a business, you can also ask that business. Depending on where you live
        (for example the EU, UK or California) you may have further rights, including complaining to your data
        protection authority.
      </p>

      <h2>Security</h2>
      <p>
        Connections use HTTPS. Passwords are hashed, session tokens are stored only as hashes, and Google sign-in uses
        PKCE and a state check. No system is perfectly secure, but we work to protect your data and will tell affected
        people about a breach as the law requires.
      </p>

      <h2>International transfers</h2>
      <p>
        CalBuz is used worldwide and our providers may store data in other countries. Where the law requires it, we
        rely on appropriate safeguards for those transfers.
      </p>

      <h2>Children</h2>
      <p>
        Owner accounts are for people aged 16 or over. Clients under 16 should book with a parent or guardian.
      </p>

      <h2>Changes</h2>
      <p>
        We will update this page when our practices change and change the date at the top. For significant changes we
        will tell owners by email or in the app.
      </p>

      <p className="mt-10 text-muted">
        See also our <Link href="/terms">Terms of service</Link> and <Link href="/refunds">Refund policy</Link>.
      </p>
    </article>
  );
}
