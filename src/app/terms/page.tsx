import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { LegalPage } from "../legal/legal-page";

export const metadata: Metadata = { title: "Terms of Service | Mystery Match" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      summary="Mystery Match is for adults. You answer questions, we suggest people you might get along with, and a chat opens only when you both say yes. Be honest, be kind, and don't use the service to harm anyone."
    >
      <h2>1. Who we are</h2>
      <p>{LEGAL.serviceName} (“we”, “us”) is operated by {LEGAL.operator}, {LEGAL.address}. You can reach us at {LEGAL.contactEmail}. By signing in or using {LEGAL.siteUrl} you agree to these terms and to our <Link href="/privacy">Privacy Policy</Link> and <Link href="/refunds">Refund Policy</Link>.</p>

      <h2>2. Eligibility</h2>
      <p>You must be at least 18 years old and legally able to enter a contract. Age is self-reported, and we may remove accounts we reasonably believe belong to someone under 18. You may hold one account and must provide accurate information about your age, gender and preferences.</p>

      <h2>3. What the service does</h2>
      <p>You choose a nickname, answer a questionnaire, and set who you would like to meet. We use your answers and preferences to suggest other adults, shown without photos. If you both choose to say hello, a private chat opens. If both of you choose to share an Instagram handle, each sees the other’s and the chat closes. We do not guarantee that you will receive any introduction, find a match, or form a relationship, and we do not verify the identity, background or intentions of any member.</p>

      <h2>4. Your account</h2>
      <p>You sign in with Google or with an email address and password. You are responsible for activity on your account and for keeping your credentials secure. Passwords can’t currently be reset, so keep yours safe. Repeated wrong passwords temporarily lock an account. You can pause matching or permanently delete your account at any time from the account page.</p>

      <h2>5. Paid introductions</h2>
      <p>Where payments are switched on, each new introduction is a one-time purchase at the price shown at checkout before you pay. There is no subscription and no automatic renewal. Payments are processed by Razorpay. A payment unlocks one new introduction; if no suitable person is available, your payment stays unused and available. Refunds are covered in our <Link href="/refunds">Refund Policy</Link>.</p>

      <h2>6. How to behave</h2>
      <p>You agree not to:</p>
      <ul>
        <li>harass, threaten, deceive, impersonate or pressure another member;</li>
        <li>send sexual, hateful, violent or illegal content, or solicit money or personal financial information;</li>
        <li>use the service for commercial promotion, escorting, or any unlawful purpose;</li>
        <li>try to identify other members from blind profiles, collect their data, or use bots, scraping or automation;</li>
        <li>interfere with the service, test its security without permission, or bypass payment, blocks or limits.</li>
      </ul>

      <h2>7. Safety, reports and blocking</h2>
      <p>You can block and report the other person from any open chat. Reporting closes the chat for both people and sends the reason you select to us for review. We may remove content, suspend or delete accounts, and keep records needed to enforce these terms or comply with law. We do not monitor chats in real time, so if you are in danger contact local emergency services first. Meet people in public places and do not share financial details or other sensitive information with someone you have only just met.</p>

      <h2>8. Your content</h2>
      <p>You keep ownership of what you submit. You give us a limited licence to store, process and display it as needed to run the service, for example to show your nickname to a suggested member or deliver your messages to your chat partner.</p>

      <h2>9. Availability and changes</h2>
      <p>The service is provided “as is” and may change, be interrupted or be withdrawn. We may update these terms; when we do, we will change the date above, and continued use after that means you accept the update. If a change materially affects your paid access we will tell you.</p>

      <h2>10. Limits of liability</h2>
      <p>To the extent the law allows, we are not liable for the conduct of members, for meetings or relationships arising from the service, or for indirect or consequential loss. Our total liability to you for any claim is limited to the amount you paid us in the three months before the claim. Nothing in these terms limits liability that cannot be limited under applicable law.</p>

      <h2>11. Ending your use</h2>
      <p>You may stop using the service and delete your account whenever you like. We may suspend or end your access if you break these terms or put others at risk.</p>

      <h2>12. Governing law</h2>
      <p>These terms are governed by the laws of India. Courts at {LEGAL.jurisdiction} have jurisdiction over disputes, subject to any rights you have under consumer protection law.</p>

      <h2>13. Contact</h2>
      <p>Questions, complaints or requests: {LEGAL.contactEmail}. Signed-in members can also use the in-app support form.</p>
    </LegalPage>
  );
}
