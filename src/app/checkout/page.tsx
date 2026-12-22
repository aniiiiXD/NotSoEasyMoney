import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { getOwnProfile } from "@/lib/local-matching";
import { hasAnswers } from "@/lib/personality";
import { matchWithoutAnswers } from "@/lib/quiz-config";
import { discoveryAccess } from "@/lib/discovery-access";
import { formatPaymentAmount } from "@/lib/billing-config";
import { introStatus } from "@/lib/credits";
import CheckoutButton from "./checkout-button";
import PayuCheckout from "./payu-checkout";
import UpiCheckout from "./upi-checkout";
import styles from "../app.module.css";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  const userId = (await auth())?.user?.id;
  if (!userId) redirect("/sign-in");
  const profile = await getOwnProfile(getDb(), userId);
  if (!profile || (!matchWithoutAnswers() && !hasAnswers(profile.answers))) redirect("/join?edit=1");
  const access = await discoveryAccess(userId);
  if (!access.enabled) redirect("/discover");
  const { payment } = await searchParams;
  const price = formatPaymentAmount(access.amount);
  const testMode = access.mode === "test";
  const status = access.enabled ? await introStatus(userId, access.mode) : null;
  const starter = access.packs[0]?.fixed === true;
  return <main className={styles.page}>
    <header className={styles.header}><div className={styles.headerTop}>
      <Link className={styles.wordmark} href="/">Mystery Match</Link>
      <Link className={styles.headerLink} href="/account">Account & support</Link>
    </div></header>
    <section className={styles.narrow}>
      <div className={styles.intro}>
        <p className={styles.kicker}>{testMode ? "TEST MODE · NO REAL CHARGE" : "BUY INTROS"}</p>
        <h1>{status && status.left > 0 ? "Buy more intros" : "Get your intros"}</h1>
        <p>{starter ? `Start with ${access.packs[0].credits} intros for ${price}. 1 intro = 1 new person. After that, each new intro is ${formatPaymentAmount(access.perIntro)}.` : `${formatPaymentAmount(access.perIntro)} = 1 intro = 1 new person. Buy as many as you like.`}</p>
        {status && !starter && <p><strong>You have {status.left} {status.left === 1 ? "intro" : "intros"} left.</strong> Bought {status.bought}, used {status.used}.</p>}
      </div>
      <p className={styles.helper}>No match guaranteed. Unused intros stay. No subscription.</p>
      {access.provider === "upi"
        ? <UpiCheckout paidBought={status?.paidBought ?? 0} configured={access.configured} testMode={testMode} packs={access.packs.map(pack => ({ ...pack, price: formatPaymentAmount(pack.amount) }))} />
        : access.provider === "flowfinance"
        ? <CheckoutButton paidBought={status?.paidBought ?? 0} configured={access.configured} testMode={testMode} amount={access.amount} price={price} packs={access.packs.map(pack => ({ ...pack, price: formatPaymentAmount(pack.amount) }))} />
        : access.provider === "payu"
        ? <PayuCheckout configured={access.configured} testMode={testMode} price={price} notice={payment} />
        : <CheckoutButton configured={access.configured} testMode={testMode} amount={access.amount} price={price} />}
      <p className={styles.helper}><Link href="/join?edit=1">Review my profile</Link> · <Link href="/support">Contact support</Link></p>
    </section>
  </main>;
}
