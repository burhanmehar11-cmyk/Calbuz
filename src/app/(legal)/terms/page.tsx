import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { Contact } from "../contact";

export const metadata: Metadata = {
  alternates: { canonical: "/terms" },
  title: "Terms of service",
  description: "The terms for using CalBuz to take and make bookings.",
};

export default function TermsPage() {
  return (
    <article>
      <h1>Terms of service</h1>
      <p className="text-muted">Last updated 28 December 2026</p>

      <p>
        These terms apply when you use CalBuz at {LEGAL.site.replace("https://", "")}, either as a business taking
        bookings (an &ldquo;owner&rdquo;) or as a client making one. By creating an account or making a booking you
        agree to them. CalBuz is provided by {LEGAL.legalName}
        {LEGAL.legalAddress ? `, ${LEGAL.legalAddress}` : ""} (&ldquo;we&rdquo;, &ldquo;us&rdquo;). Questions:{" "}
        <Contact />.
      </p>

      <h2>1. The service</h2>
      <p>
        CalBuz lets owners publish a booking page, set services, prices and opening hours, and manage bookings,
        reminders and clients. We may add, change or remove features over time.
      </p>

      <h2>2. Accounts</h2>
      <ul>
        <li>Owners must be at least 16 and give accurate details.</li>
        <li>Keep your login secure. You are responsible for what happens in your account.</li>
        <li>If you sign in with Google, Google&rsquo;s own terms also apply to your Google account.</li>
      </ul>

      <h2>3. Owners&rsquo; responsibilities</h2>
      <ul>
        <li>
          You are responsible for your services, prices, availability, cancellation and deposit rules, and for honouring
          bookings made through your page.
        </li>
        <li>
          You decide what you ask clients for. Collect only what you need, tell clients how you use it, and follow the
          privacy and consumer laws that apply to your business.
        </li>
        <li>
          Messages you send to clients through WhatsApp or email are yours. Send them only to clients who expect to hear
          from you, and follow WhatsApp&rsquo;s terms.
        </li>
        <li>
          Payments, deposits and refunds are between you and your clients. CalBuz shows your payment links and
          accounts, lets clients tell you they paid and lets you record payments; it does not hold your clients&rsquo;
          money. If you connect Stripe or PayPal, clients pay into your own account under that provider&rsquo;s terms.
        </li>
      </ul>

      <h2>4. Clients</h2>
      <p>
        A booking is an agreement between you and the business, not with CalBuz. The business&rsquo;s own rules on
        prices, deposits, lateness, no-shows and cancellations apply. Please give accurate contact details and cancel
        through your booking link if you can&rsquo;t make it.
      </p>

      <h2>5. Acceptable use</h2>
      <p>Don&rsquo;t use CalBuz to:</p>
      <ul>
        <li>break the law, or offer illegal services;</li>
        <li>send spam or messages people didn&rsquo;t ask for;</li>
        <li>impersonate someone or mislead clients;</li>
        <li>upload harmful code, probe or overload the service, or get around its security or limits;</li>
        <li>collect other people&rsquo;s data without a lawful reason.</li>
      </ul>
      <p>We may suspend or close accounts that do.</p>

      <h2>6. Plans, payment and refunds</h2>
      <p>
        CalBuz has a free plan and paid plans (Pro and Team) as shown on our <Link href="/#pricing">pricing</Link>.
        The price, currency, any tax and the billing period (monthly or yearly) are shown before you pay.
      </p>
      <ul>
        <li>
          Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for
          all our orders. Paddle provides all customer service inquiries about payments and handles returns, and
          Paddle&rsquo;s{" "}
          <a href="https://www.paddle.com/legal/checkout-buyer-terms" rel="noopener noreferrer">
            buyer terms
          </a>{" "}
          apply to your purchase.
        </li>
        <li>
          Paid plans renew automatically at the end of each period until you cancel. You can cancel at any time; your
          plan stays active until the end of the period you have paid for.
        </li>
        <li>
          You can get a full refund within {LEGAL.refundDays} days of any payment. See our{" "}
          <Link href="/refunds">Refund policy</Link>.
        </li>
        <li>We will tell you at least 30 days before changing the price of a plan you are on.</li>
      </ul>

      <h2>7. Your content and data</h2>
      <p>
        You keep ownership of what you put into CalBuz. You allow us to store, process and display it only to run the
        service for you. Our <Link href="/privacy">Privacy policy</Link> explains how we handle personal data. You can
        ask us to export or delete your data at any time.
      </p>
      <p>
        Some features use AI, and what it writes can be wrong. Check a draft before you publish it. The assistant on a booking page answers
        from what the business has entered, so owners should keep that up to date. If a detail matters to you, confirm it with the business.
      </p>

      <h2>8. Our name and software</h2>
      <p>
        The CalBuz name, logo and software belong to us. You may link to your booking page and use our &ldquo;Book
        now&rdquo; button and embed code to promote it, but not copy or resell the service.
      </p>

      <h2>9. Availability</h2>
      <p>
        We work to keep CalBuz running and your data safe, but the service is provided &ldquo;as is&rdquo; and may
        sometimes be unavailable. Keep your own record of important bookings; you can export them at any time.
      </p>

      <h2>10. Liability</h2>
      <p>
        To the extent the law allows, CalBuz is not liable for indirect or consequential losses, lost profits or lost
        bookings, or for disputes between owners and clients. Our total liability to an owner is limited to the amount
        they paid us in the 12 months before the claim. Nothing in these terms limits liability that cannot be limited
        by law, or your rights as a consumer.
      </p>

      <h2>11. Ending</h2>
      <p>
        You can stop using CalBuz at any time and ask us to delete your account. We may suspend or close an account
        that breaks these terms, and will give notice where we reasonably can.
      </p>

      <h2>12. Changes</h2>
      <p>
        We may update these terms. We will change the date at the top and, for significant changes, tell owners by
        email or in the app before they take effect. Continuing to use CalBuz after that means you accept the new
        terms.
      </p>

      <p className="mt-10 text-muted">
        See also our <Link href="/privacy">Privacy policy</Link> and <Link href="/refunds">Refund policy</Link>.
      </p>
    </article>
  );
}
