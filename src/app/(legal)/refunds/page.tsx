import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { Contact } from "../contact";

export const metadata: Metadata = {
  alternates: { canonical: "/refunds" },
  title: "Refund policy",
  description: `CalBuz paid plans can be refunded in full within ${LEGAL.refundDays} days. How to cancel and ask for a refund.`,
};

export default function RefundsPage() {
  const days = LEGAL.refundDays;
  return (
    <article>
      <h1>Refund policy</h1>
      <p className="text-muted">Last updated {LEGAL.updated}</p>

      <p>
        This policy covers payments for CalBuz plans (Pro and Team), sold by {LEGAL.legalName}. Payments are processed
        by our reseller{" "}
        <a href="https://www.paddle.com" rel="noopener noreferrer">
          Paddle.com
        </a>
        , the Merchant of Record for CalBuz orders. Questions: <Contact />.
      </p>

      <h2>{days}-day money-back guarantee</h2>
      <p>
        If CalBuz isn&rsquo;t right for you, ask for a refund within {days} days of a payment and we will refund that
        payment in full. You don&rsquo;t need to give a reason. This applies to your first payment, to renewals
        (monthly or yearly), and to upgrades.
      </p>

      <h2>After {days} days</h2>
      <ul>
        <li>
          You can cancel at any time. Your plan stays active until the end of the period you have paid for and then
          does not renew. You are not charged again.
        </li>
        <li>
          Payments older than {days} days are not normally refunded. If something went wrong (for example a charge you
          didn&rsquo;t expect, or the service didn&rsquo;t work for you), contact us and we will look at it fairly.
        </li>
        <li>Nothing in this policy limits your rights under the consumer laws that apply where you live.</li>
      </ul>

      <h2>How to cancel or ask for a refund</h2>
      <ul>
        <li>
          Contact us (<Contact />) from the email address on your account, with the date of the payment.
        </li>
        <li>
          Or use the link in Paddle&rsquo;s receipt email, or look up your order at{" "}
          <a href="https://paddle.net" rel="noopener noreferrer">
            paddle.net
          </a>
          .
        </li>
      </ul>
      <p>
        Refunds go back to the card or account you paid with, usually within 5 to 10 business days depending on your
        bank. Any tax charged on the payment is refunded with it.
      </p>

      <h2>The free plan</h2>
      <p>The free plan costs nothing, so there is nothing to refund.</p>

      <h2>Payments to businesses</h2>
      <p>
        Deposits and prices that clients pay to a business they book with (for example by card, PayPal, a wallet or a
        bank transfer) go to that business, not to CalBuz. The business handles refunds of those payments under its
        own policy, so please contact the business you booked with.
      </p>

      <p className="mt-10 text-muted">
        See also our <Link href="/terms">Terms of service</Link> and <Link href="/privacy">Privacy policy</Link>.
      </p>
    </article>
  );
}
