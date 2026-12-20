import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AuthError } from "next-auth";
import { auth, authConfigured, googleConfigured, passwordConfigured, signIn } from "@/auth";
import { AccountInputError, createPasswordAccount } from "@/lib/password-accounts";
import { signInErrorMessage } from "./auth-error";
import { getDb } from "@/lib/db";
import { getActiveReferral, REFERRAL_COOKIE, verifyReferralCode } from "@/lib/referrals";
import styles from "./sign-in.module.css";

async function googleLogin() {
  "use server";
  if (!authConfigured || !googleConfigured) redirect("/sign-in?error=Configuration");
  try {
    await signIn("google", { redirectTo: "/signup/complete" });
  } catch (error) {
    if (error instanceof AuthError) redirect("/sign-in?error=OAuthSignInError");
    throw error;
  }
}

function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

async function passwordLogin(formData: FormData) {
  "use server";
  if (!authConfigured || !passwordConfigured) redirect("/sign-in?error=Configuration");
  try {
    await signIn("credentials", { email: formText(formData, "email"), password: formText(formData, "password"), redirectTo: "/signup/complete" });
  } catch (error) {
    if (error instanceof AuthError) redirect("/sign-in?error=CredentialsSignin");
    throw error;
  }
}

async function passwordSignup(formData: FormData) {
  "use server";
  if (!authConfigured || !passwordConfigured) redirect("/sign-in?error=Configuration");
  const email = formText(formData, "email");
  const password = formText(formData, "password");
  if (formText(formData, "adult") !== "on") redirect("/sign-in?mode=signup&error=SignupAge");
  try {
    const code = verifyReferralCode((await cookies()).get(REFERRAL_COOKIE)?.value, process.env.AUTH_SECRET);
    await createPasswordAccount(getDb(), email, password, code);
  } catch (error) {
    if (error instanceof AccountInputError) {
      redirect(`/sign-in?mode=signup&error=${error.problem === "email" ? "SignupEmail" : error.problem === "password" ? "SignupPassword" : "SignupExists"}`);
    }
    redirect("/sign-in?mode=signup&error=Default");
  }
  try {
    await signIn("credentials", { email, password, redirectTo: "/signup/complete" });
  } catch (error) {
    if (error instanceof AuthError) redirect("/sign-in?error=CredentialsSignin");
    throw error;
  }
}

async function clearReferral() {
  "use server";
  (await cookies()).delete(REFERRAL_COOKIE);
  redirect("/sign-in");
}

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ error?: string; referral?: string; mode?: string }>;
}) {
  if (authConfigured && (await auth())?.user?.id) redirect("/join");
  const { error, referral: referralStatus, mode } = await searchParams;
  const signup = mode === "signup";
  const errorMessage = signInErrorMessage(error);
  const code = verifyReferralCode((await cookies()).get(REFERRAL_COOKIE)?.value, process.env.AUTH_SECRET);
  const referral = code && process.env.DATABASE_URL ? await getActiveReferral(getDb(), code) : null;
  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <Link href="/" className={styles.brand}><span className="brand-mark" aria-hidden="true" />Mystery Match</Link>
        <Link href="/" className={styles.home}>Back home <span aria-hidden="true">→</span></Link>
      </header>
      <section className={styles.card}>
        <p className={styles.eyebrow}>WELCOME TO MYSTERY MATCH</p>
        <h1>Good to see you.</h1>
        <p className={styles.intro}>Sign in to start making more meaningful connections.</p>
        {errorMessage && <p className={styles.error} role="alert">{errorMessage}</p>}
        {referralStatus === "invalid" && <p className={styles.error} role="status">This invitation link is invalid or no longer active.</p>}
        {referral && <div className={styles.referral}>
          <p>Invited by <strong>{referral.label}</strong>. If you create an account, your signup will be counted for this invitation.</p>
          <form action={clearReferral}><button type="submit">Remove invitation</button></form>
        </div>}
        <form action={googleLogin}>
          <button className={styles.google} type="submit" disabled={!googleConfigured || !authConfigured}>
            <span className={styles.googleMark} aria-hidden="true">G</span> Continue with Google
          </button>
        </form>
        {!authConfigured && !process.env.VERCEL && <p className={styles.setup}>Sign-in needs local setup. See the project setup guide to get started.</p>}
        {!googleConfigured && <p className={styles.setup}>Google sign-in will be available once connected.</p>}
        {passwordConfigured && <>
          <p className={styles.divider}><span>or use your email</span></p>
          <form action={signup ? passwordSignup : passwordLogin} className={styles.emailForm}>
            <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
            <label>Password<input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 10 : 1} maxLength={128} /></label>
            {signup && <label className={styles.check}><input name="adult" type="checkbox" required /> I’m 18 or over and agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.</label>}
            <button className={styles.primary} type="submit">{signup ? "Create account" : "Sign in"}</button>
          </form>
          <p className={styles.switch}>{signup
            ? <>Already have an account? <Link href="/sign-in">Sign in</Link></>
            : <>New here? <Link href="/sign-in?mode=signup">Create an account</Link></>}</p>
        </>}
        <p className={styles.fine}>For adults 18 and over. Other members only ever see your nickname. We can’t reset forgotten passwords yet, so keep yours safe.</p>
      </section>
      <p className={styles.foot}>A little more getting to know you.</p>
    </main>
  );
}
