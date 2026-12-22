"use client";

import { useEffect, useState, type FormEvent } from "react";
import { normalizePhone } from "@/lib/phone";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { emptyAnswers, hasEnoughAnswers, QUESTIONS, type AnswerValue, type PersonalityAnswers, type PersonalityQuestionId } from "@/lib/personality";
import type { ProfileInput } from "@/lib/local-matching";
import AiInterview from "./ai-interview";
import styles from "../app.module.css";

const genderOptions = ["woman", "man", "nonbinary", "another identity"] as const;

export default function ProfileForm({ initial, initialPhone = "", initialMood = "", eventOn = false, logout, paymentRequired, price, testMode, aiEnabled = false, questionIds, canSkip = false }: { initial: ProfileInput | null; initialPhone?: string; initialMood?: string; eventOn?: boolean; logout: () => Promise<void>; paymentRequired: boolean; price: string; testMode: boolean; aiEnabled?: boolean; questionIds: PersonalityQuestionId[]; canSkip?: boolean }) {
  const router = useRouter();
  const [alias, setAlias] = useState(initial?.alias ?? "");
  const [phone, setPhone] = useState(initialPhone);
  const [mood, setMood] = useState(initialMood || (eventOn ? "yes" : ""));
  const [age, setAge] = useState(initial ? String(initial.age) : "");
  const [gender, setGender] = useState(initial?.gender ?? "");
  const [seeking, setSeeking] = useState<string[]>(initial?.seeking ?? []);
  const [minAge, setMinAge] = useState(initial ? String(initial.minAge) : "18");
  const [maxAge, setMaxAge] = useState(initial ? String(initial.maxAge) : "99");
  const shown = QUESTIONS.filter((q) => questionIds.includes(q.id));
  const lastStep = shown.length + 1;
  const [answers, setAnswers] = useState<PersonalityAnswers>(() => initial?.answers ?? emptyAnswers());
  const [analyticsConsent, setAnalyticsConsent] = useState(initial?.analyticsConsent ?? false);
  // Someone who saved their basics and left comes back to the questions, not the first screen.
  const [step, setStep] = useState(() => {
    if (!initial || initial.seeking.length === 0 || hasEnoughAnswers(initial.answers)) return 0;
    const firstOpen = shown.findIndex((q) => initial.answers[q.id] === null);
    return firstOpen === -1 ? 1 : firstOpen + 1;
  });
  // The first screen is two short parts: about you, then who you want to meet. Each is saved.
  const [part, setPart] = useState<"about" | "prefs">(() => initial && initial.seeking.length === 0 ? "prefs" : "about");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [skipped, setSkipped] = useState<Set<PersonalityQuestionId>>(() => new Set());
  const answered = shown.filter((q) => answers[q.id] !== null).length;
  const answeredTotal = Object.values(answers).filter((answer) => answer !== null).length;
  const question = step > 0 && step <= shown.length ? shown[step - 1] : null;

  useEffect(() => {
    if (step > 0) document.getElementById(step === lastStep ? "privacy-title" : "question-title")?.focus();
  }, [step, lastStep]);

  function goToStep(next: number) {
    setError("");
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function answerQuestion(id: PersonalityQuestionId, value: AnswerValue) {
    setAnswers((previous) => ({ ...previous, [id]: value }));
    setSkipped((previous) => { const next = new Set(previous); next.delete(id); return next; });
  }

  async function saveProfile(profile: unknown) {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile) });
      const body = await response.json();
      if (!response.ok) { setError(body.error ?? "Could not save your profile."); return; }
      router.push(body.nextUrl === "/checkout" ? "/checkout" : "/discover");
      router.refresh();
    } catch {
      setError("Could not connect. Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  /** Best effort: keep the basics and the answers so far, so leaving at any step loses nothing. */
  async function saveDraft(withAnswers: boolean) {
    const basics = { draft: true, alias, age: Number(age), gender, seeking, minAge: Number(minAge), maxAge: Number(maxAge) };
    try { await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(withAnswers ? { ...basics, answers } : basics) }); } catch { /* keep going */ }
  }

  async function skipQuiz() {
    // Basics are already saved; make sure, then go meet people. Answers can come later.
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft: true, alias, age: Number(age), gender, seeking, minAge: Number(minAge), maxAge: Number(maxAge) }) });
      if (!response.ok) { setError((await response.json().catch(() => ({}))).error ?? "Could not save. Please try again."); return; }
      router.push("/discover"); router.refresh();
    } catch { setError("Could not connect. Please try again."); } finally { setSaving(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (step === 0 && part === "about") {
      if (!normalizePhone(phone)) { setError("Enter your 10-digit mobile number."); return; }
      if (eventOn && !mood) { setError("Choose WhatsApp or chat."); return; }
      setSaving(true);
      try {
        const response = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft: true, stage: "about", alias, age: Number(age), gender, phone, ...(eventOn && mood ? { moodIndigo: mood === "yes" } : {}) }) });
        if (response.status === 400) { setError(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? "Please check the details."); setSaving(false); return; }
      } catch { /* keep going */ }
      setSaving(false);
      setPart("prefs"); setError(""); window.scrollTo({ top: 0 });
      return;
    }
    if (step === 0) {
      if (seeking.length === 0) { setError("Choose at least one option for who you’d like to meet."); return; }
      if (Number(minAge) > Number(maxAge)) { setError("Your preferred age range must start at or below the end of the range."); return; }
    }
    // Save after every step so leaving mid-quiz never loses the member or their answers. Never blocks the quiz.
    if (step < lastStep) await saveDraft(step > 0);
    if (step < lastStep) { goToStep(step + 1); return; }
    if (answeredTotal < 3) { setError("Please answer at least 3 questions."); return; }
    await saveProfile({ alias, age: Number(age), gender, seeking, minAge: Number(minAge), maxAge: Number(maxAge), answers, analyticsConsent });
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <Link href="/" className={styles.wordmark}><span className="brand-mark" aria-hidden="true" />Mystery Match</Link>
          {initial ? <Link className={styles.headerLink} href="/discover">Back to introductions</Link> : <><Link className={styles.headerLink} href="/account">Account & support</Link><form action={logout}><button className={styles.signOut} type="submit">Sign out</button></form></>}
        </div>
      </header>
      <main className={styles.narrow}>
        {initial && !hasEnoughAnswers(initial.answers) && step === 0 && <p className={styles.demoNote}><strong>New questions.</strong> We’ve updated the questionnaire. Please answer the new questions to keep getting introductions.</p>}
        <div className={styles.progressHeader} aria-live="polite"><span>{initial ? "Edit profile" : "Your profile"}</span><span>Step {step === 0 ? (part === "about" ? 1 : 2) : step + 2} of {lastStep + 2}</span></div>
        <div className={styles.progressTrack} aria-hidden="true"><span style={{ width: `${((step === 0 ? (part === "about" ? 1 : 2) : step + 2) / (lastStep + 2)) * 100}%` }} /></div>
        <form className={styles.form} onSubmit={submit}>
          {step === 0 && <section className={styles.formSection} aria-labelledby="about-title">
            <div className={styles.intro}><p className={styles.kicker}>{part === "about" ? "Step 1" : "Step 2"}</p><h1 id="about-title">{part === "about" ? "Pick a nickname." : "Who do you want to meet?"}</h1><p>{part === "about" ? "Use a name that is not your real name. You must be 18 or older." : "Choose who you want to meet and their age."}</p></div>
            {paymentRequired && <p className={styles.notice}>Each new introduction costs {price} after your profile is ready. {testMode && "Test mode: no real money is charged."}</p>}
            {part === "about" && <div className={styles.fieldGrid}>
              <label className={styles.field}>Your nickname<input required minLength={2} maxLength={24} value={alias} onChange={(event) => setAlias(event.target.value)} placeholder="e.g. moonbeam" autoComplete="off" /></label>
              <label className={styles.field}>Your age<input required type="number" min={18} max={120} value={age} onChange={(event) => setAge(event.target.value)} placeholder="18+" inputMode="numeric" /></label>
              <label className={styles.field}>Your mobile number<input required type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={16} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="10-digit number" /><small>Only our team and the people you match with (if you pick WhatsApp) can see this.</small></label>
              {eventOn && <fieldset className={styles.fieldset}><legend>How do you want to talk to your matches?</legend><div className={styles.choiceRow}>{(["yes", "no"] as const).map((option) => <label className={styles.choice} key={option}><input type="radio" name="mood-indigo" checked={mood === option} onChange={() => setMood(option)} /><span>{option === "yes" ? "WhatsApp (swap numbers)" : "Chat here"}</span></label>)}</div><small>Until 25 Dec, matches talk on WhatsApp. When you both say hello, you swap numbers. After that, everyone chats here.</small></fieldset>}
              <label className={styles.field}>I identify as<select required value={gender} onChange={(event) => setGender(event.target.value)}><option value="">Choose one</option>{genderOptions.map((option) => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}</select></label>
            </div>}
            {part === "prefs" && <fieldset className={styles.fieldset}><legend>I’d like to meet</legend><div className={styles.choiceRow}>{genderOptions.map((option) => <label className={styles.choice} key={option}><input type="checkbox" checked={seeking.includes(option)} onChange={(event) => setSeeking((previous) => event.target.checked ? [...previous, option] : previous.filter((item) => item !== option))} /><span>{option[0].toUpperCase() + option.slice(1)}</span></label>)}</div></fieldset>}
            {part === "prefs" && <div className={styles.ageRow}><label className={styles.field}>Preferred age from<input type="number" required min={18} max={120} value={minAge} onChange={(event) => setMinAge(event.target.value)} inputMode="numeric" /></label><label className={styles.field}>To<input type="number" required min={18} max={120} value={maxAge} onChange={(event) => setMaxAge(event.target.value)} inputMode="numeric" /></label></div>}
          </section>}

          {chatOpen && <AiInterview onCancel={() => setChatOpen(false)} onDone={(inferred) => { setAnswers(inferred); setSkipped(new Set()); setChatOpen(false); goToStep(lastStep); }} />}

          {question && !chatOpen && <section className={styles.formSection} aria-labelledby="question-title">
            {aiEnabled && step === 1 && <div className={styles.notice}><strong>Prefer to just talk?</strong> <button type="button" className={styles.backButton} onClick={() => setChatOpen(true)}>Chat with our AI matchmaker instead</button></div>}
            <div className={styles.intro}><p className={styles.kicker}>Question {step} of {shown.length}</p><h1 id="question-title" tabIndex={-1}>{question.prompt}</h1><p>Pick what feels true for you. Every answer is okay.</p></div>
            <fieldset className={styles.question} aria-labelledby="question-title">
              <div className={styles.answerList}>{question.anchors.map((anchor, index) => {
                const value = (index + 1) as AnswerValue;
                return <label className={styles.answer} key={anchor}><input type="radio" name={question.id} checked={answers[question.id] === value} onChange={() => answerQuestion(question.id, value)} /><span>{anchor}</span></label>;
              })}<label className={styles.answer}><input type="radio" name={question.id} checked={skipped.has(question.id)} onChange={() => { setAnswers((previous) => ({ ...previous, [question.id]: null })); setSkipped((previous) => new Set(previous).add(question.id)); }} /><span>Skip this one</span></label></div>
            </fieldset>
          </section>}

          {step === lastStep && !chatOpen && <section className={styles.formSection} aria-labelledby="privacy-title">
            <div className={styles.intro}><p className={styles.kicker}>One last thing</p><h1 id="privacy-title" tabIndex={-1}>Your data, your choice.</h1><p>Your profile is stored in our database. Other people see only your nickname during introductions.</p></div>
            <div className={styles.privacyBlock}>
              {initial ? <p>Manage your usage analytics choice in <Link href="/analytics/consent">privacy settings</Link>.</p> : <><label className={styles.consent}><input type="checkbox" checked={analyticsConsent} onChange={(event) => setAnalyticsConsent(event.target.checked)} /><span>Allow usage events to be included in aggregated analytics.</span></label><Link href="/analytics/consent" target="_blank">Learn about analytics</Link></>}
            </div>
            <p className={styles.answerCount}>{answered} of {shown.length} questions answered</p>
            <p className={styles.helper}>Your answers help suggest introductions; they can’t predict chemistry.</p>
            {paymentRequired && <div className={styles.notice}><strong>One new introduction · {price}</strong><p>Your profile is saved before checkout. Pay using UPI or another available payment method. Each payment reveals one person. No subscription; payment does not guarantee a mutual match.{testMode && " This is a test payment; no real money is charged."}</p></div>}
          </section>}

          {error && <div className={styles.error} role="alert"><p>{error}</p>{step === lastStep && answeredTotal < 3 && <button type="button" onClick={() => goToStep(1)}>Review questions</button>}</div>}
          {canSkip && step >= 1 && step < lastStep && !chatOpen && <p className={styles.helper}>In a hurry? <button type="button" className={styles.backButton} disabled={saving} onClick={() => void skipQuiz()}>Skip for now</button> Answering questions later gives you better matches.</p>}
          {!chatOpen && <div className={styles.submitRow}>
            {(step > 0 || part === "prefs") && <button className={styles.backButton} type="button" onClick={() => { if (step === 0) { setPart("about"); window.scrollTo({ top: 0 }); } else if (step === 1) { setPart("prefs"); goToStep(0); } else goToStep(step - 1); }}>Back</button>}
            <button className={styles.primary} disabled={saving} type="submit">{saving ? "Saving…" : step < lastStep ? "Continue" : paymentRequired ? `Continue to payment · ${price}` : initial ? "Save preferences" : "See introductions"}</button>
          </div>}
        </form>
      </main>
    </div>
  );
}
