import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { LegalPage } from "../legal/legal-page";

export const metadata: Metadata = { title: "Privacy Policy | Mystery Match" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      summary="We collect what we need to introduce you to people and take payment: a sign-in identity, a nickname, your answers, your chats, and a payment record. We don’t sell your data, other members never see your name, email or photo, and you can delete your account at any time."
    >
      <h2>1. Who is responsible</h2>
      <p>{LEGAL.serviceName} is operated by {LEGAL.operator}, based in {LEGAL.address}. Contact us about privacy at {LEGAL.contactEmail}.</p>

      <h2>2. What we collect</h2>
      <ul>
        <li><strong>Sign-in.</strong> When you sign in with Google we receive OpenID and basic-profile scopes and keep Google’s stable account identifier to recognise you and your Google email address so we can tell you about matches, likes and messages. We do not store your Google name or picture, and we never show your email to other members or put it in your session.</li>
        <li><strong>Email and password.</strong> If you sign up with email instead of Google, we store your email address and a salted one-way hash of your password (never the password itself). The email is used to sign you in and to send notices about your matches, likes and messages; it is not verified, not shown to other members, and not used for marketing. We can’t yet reset forgotten passwords.</li>
        <li><strong>Profile.</strong> Nickname, age, gender, who you want to meet and the age range, and your questionnaire answers. Answers are used to rank introductions.</li>
        <li><strong>Mobile number.</strong> We ask for your 10-digit mobile number on the first sign-up step. Our team can see it and uses it to contact you about your account or payment. During the Mood Indigo event (until 25 Dec 2026), if you choose WhatsApp and a mutual match does too, each of you is shown the other’s number so you can talk on WhatsApp; no other member sees it. You can choose chat instead. It is deleted when you delete your account.</li>
        <li><strong>AI chat (optional).</strong> If you choose to talk with our AI matchmaker instead of answering the quiz, what you type in that chat is sent to our AI provider, Hyde Inference, to work out your quiz answers. We do not send your name, email, account identifier or chat messages with other members, and we do not keep the AI conversation; we save only the resulting answers, which you can review and change. Our team may also use the same provider to suggest introductions from members’ ages, genders and quiz answers, again without names or identifiers.</li>
        <li><strong>Activity.</strong> Your likes and passes, chats and message text, blocks and reports, and the Instagram handle if you choose to share one.</li>
        <li><strong>Last active.</strong> When you last used discover or chat. Our team can see it to run the service and help members; other members cannot, and it only nudges how introductions are ordered.</li>
        <li><strong>Payments.</strong> Order and payment identifiers, amounts, status and refunds. Our payment providers (Razorpay or PayU) collect your UPI, card or bank details directly; we never see or store them. When you pay through PayU you enter your email and mobile number at checkout; we pass them to PayU for your receipt and do not store them.</li>
        <li><strong>Support.</strong> The email and message you send in a support ticket.</li>
        <li><strong>Referrals.</strong> If you arrive through an invitation link or QR code, we store the code and link it to your account when you first sign up.</li>
        <li><strong>Operational logs.</strong> One event per request with its type, timing and outcome, kept for 90 days to run and fix the service. These contain no message text or profile answers.</li>
        <li><strong>Optional analytics.</strong> Off by default. If you opt in, we record a small set of activity events, never message text, answers, scores or other members’ identities. Turning it off deletes them.</li>
      </ul>

      <h2>3. How we use it</h2>
      <ul>
        <li>to create your profile and suggest and rank introductions;</li>
        <li>to open chats, deliver messages and enforce blocks and reports;</li>
        <li>to take payments, apply credits and handle refunds;</li>
        <li>to keep the service secure, prevent abuse and fix problems;</li>
        <li>to answer support requests and, with your opt-in, understand product usage.</li>
      </ul>
      <p>We do not sell personal data and do not use it for third-party advertising.</p>

      <h2>4. What other members see</h2>
      <p>Other members see your nickname only. They do not see your name, email, photo, Google details or questionnaire answers. Our own team can see profiles and questionnaire answers (not your chat messages) so we can run the service and introduce people by hand. A chat partner sees your messages. Your Instagram handle is shown to someone only after both of you choose to share one. Anything you write in a chat is visible to the person you are chatting with, who could copy or share it.</p>

      <h2>5. Who we share data with</h2>
      <p>We use service providers who process data for us: Google (sign-in), Neon (database hosting), Vercel (application hosting), Hyde Inference (AI, only if you use the AI chat or we ask it to suggest introductions) and our payment providers, Razorpay and PayU. We may also disclose information when the law requires it or to protect people’s safety and our rights. Some of these providers store data outside India.</p>

      <h2>6. Security</h2>
      <p>Data is encrypted in transit and stored in a hosted database with restricted access. Chats and profiles are <strong>not</strong> end-to-end encrypted, so we and our hosting providers can technically access them. No system is perfectly secure, so please do not share sensitive information in chats.</p>

      <h2>7. How long we keep it</h2>
      <ul>
        <li>Profile, chats and activity: until you delete your account.</li>
        <li>Operational logs and opt-in analytics events: 90 days.</li>
        <li>Safety reports: as long as needed to handle the report and prevent repeat abuse.</li>
        <li>Payment records: removed when you delete your account. Razorpay may keep its own records as the law requires.</li>
      </ul>

      <h2>8. Your choices and rights</h2>
      <p>You can edit or pause your profile, switch analytics on or off, and permanently delete your account from the account page; deletion removes your profile, chats, payment and support records from our database. Under applicable Indian law, including the Digital Personal Data Protection Act, 2023, you may also ask us to access, correct or erase your data, withdraw consent, or raise a grievance. Email {LEGAL.contactEmail} and we will respond within a reasonable time.</p>

      <h2>9. Age</h2>
      <p>{LEGAL.serviceName} is for adults aged 18 and over. We do not knowingly collect data from anyone younger. If you believe a minor is using the service, contact us and we will remove the account.</p>

      <h2>10. Cookies</h2>
      <p>We use essential cookies to keep you signed in and to remember an invitation code for up to 30 days. We do not use advertising cookies.</p>

      <h2>11. Changes</h2>
      <p>If we change this policy we will update the date above and, where the change is significant, tell members in the app. See also our <Link href="/terms">Terms of Service</Link> and <Link href="/refunds">Refund Policy</Link>.</p>
    </LegalPage>
  );
}
