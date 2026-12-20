import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { LegalPage } from "../legal/legal-page";

export const metadata: Metadata = { title: "Refund & Cancellation Policy | Mystery Match" };

export default function RefundsPage() {
  return (
    <LegalPage
      title="Refund & Cancellation Policy"
      summary={`If you paid for an introduction and haven’t used it, ask within ${LEGAL.refundWindowDays} days and we’ll refund it. Once an introduction has been revealed it can’t be refunded, unless something went wrong on our side.`}
    >
      <h2>What you pay for</h2>
      <p>Each payment buys one new introduction at the price shown at checkout. There is no subscription, so there is nothing to cancel and you are never charged again automatically. You are only charged when you complete a checkout.</p>

      <h2>When you get a refund</h2>
      <ul>
        <li><strong>Unused introduction.</strong> If you have not revealed the person your payment unlocks, you can ask for a full refund within {LEGAL.refundWindowDays} days of paying.</li>
        <li><strong>No one available.</strong> If no suitable person is available, nothing is revealed and your payment stays unused. You can keep it for later or ask for a refund.</li>
        <li><strong>Duplicate or failed charges.</strong> If you were charged twice, or charged but your payment was not applied, we will correct it or refund the extra amount in full.</li>
        <li><strong>Our error.</strong> If a technical fault on our side stops you from receiving or using an introduction you paid for, we will fix it or refund you.</li>
      </ul>

      <h2>When a refund is not available</h2>
      <ul>
        <li>The introduction has already been revealed to you, including where you then chose to pass on the person.</li>
        <li>You were unhappy with the person or the outcome. We cannot guarantee a match, a reply, or a relationship.</li>
        <li>Your account was suspended or removed for breaking the <Link href="/terms">Terms of Service</Link>.</li>
      </ul>

      <h2>How to ask</h2>
      <p>Email {LEGAL.contactEmail} from the address on your account, or use the support form inside the app, and include the payment ID from your Razorpay receipt. We aim to reply within 2 business days.</p>

      <h2>How refunds are paid</h2>
      <p>Approved refunds go back to the original payment method (for example the UPI account that paid) through Razorpay. Banks usually take 5–7 business days to show the money, sometimes longer. A full or partial refund removes the access that payment provided.</p>

      <h2>Deleting your account</h2>
      <p>Deleting your account removes your profile and payment records from our system. It does not by itself trigger a refund, so ask for any refund you are owed first.</p>

      <h2>Contact</h2>
      <p>{LEGAL.serviceName}, operated by {LEGAL.operator}, based in {LEGAL.address}. {LEGAL.contactEmail}.</p>
    </LegalPage>
  );
}
