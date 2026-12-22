"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import type { IntroStatus } from "@/lib/credits";
import type { Candidate } from "@/lib/matching";
import styles from "./discover.module.css";
import { useRouter } from "next/navigation";

const gradients = ["#5f7f73", "#a8745f", "#6f7d9b", "#9a8a5a", "#7a6f8f", "#8a6a6a"];
function Avatar({ name, big = false }: { name: string; big?: boolean }) {
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return <span className={`${styles.avatar} ${big ? styles.avatarBig : ""}`} style={{ background: gradients[h % gradients.length] }} aria-hidden="true">{(name.trim()[0] ?? "?").toUpperCase()}</span>;
}

type ChoiceResult = { status: "matched" | "pending"; roomId?: string };
type PendingChoice = { candidateId: string; decision: "like" | "pass" };

export default function Discovery({ whatsapp = false, banner = null, matches = [], alias, initial, logout, billing, isAdmin = false, introsLeft = 0, answered = true, status = null }: { whatsapp?: boolean; banner?: ReactNode; matches?: { id: string; alias: string }[]; alias: string; initial: Candidate[]; logout: () => Promise<void>; isAdmin?: boolean; introsLeft?: number; answered?: boolean; status?: IntroStatus | null; billing: { enabled: boolean; credit: boolean; price: string; tiers: { credits: number; each: string }[]; priorityMin: number } }) {
  const router = useRouter();
  const [revealing, setRevealing] = useState(false);
  const [candidates, setCandidates] = useState(initial);
  const [busy, setBusy] = useState<PendingChoice | null>(null);
  const [results, setResults] = useState<Record<string, ChoiceResult>>({});
  const [focusedResult, setFocusedResult] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<{ candidateId: string; message: string } | null>(null);

  useEffect(() => {
    if (focusedResult) document.getElementById(`result-${focusedResult}`)?.focus();
  }, [focusedResult]);

  function dismiss(candidateId: string) {
    setCandidates((previous) => previous.filter((candidate) => candidate.candidateId !== candidateId));
    setFocusedResult("");
  }

  async function reveal() {
    if (revealing) return;
    setRevealing(true); setNotice("");
    try {
      const response = await fetch("/api/introductions/reveal", { method: "POST" });
      const body = await response.json();
      if (response.status === 402) { router.push("/checkout"); return; }
      if (!response.ok) throw new Error(body.error || "Could not reveal an introduction.");
      setCandidates(body.candidates); setResults({});
      if (!body.candidates.length) setNotice("No new matches right now. Your intro was not used.");
      router.refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not connect. Please try again."); }
    finally { setRevealing(false); }
  }

  async function choose(candidateId: string, decision: "like" | "pass") {
    setBusy({ candidateId, decision });
    setError(null);
    setNotice("");
    try {
      const response = await fetch("/api/candidates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ candidateId, decision }) });
      const body = await response.json();
      if (!response.ok) { setError({ candidateId, message: body.error ?? "Could not save your choice." }); return; }
      if (body.status === "matched" || body.status === "pending") {
        setResults((previous) => ({ ...previous, [candidateId]: { status: body.status, roomId: typeof body.roomId === "string" ? body.roomId : undefined } }));
        setFocusedResult(candidateId);
      } else {
        dismiss(candidateId);
        setNotice("Introduction passed.");
      }
    } catch {
      setError({ candidateId, message: "Could not connect. Please try again." });
    } finally {
      setBusy(null);
    }
  }

  const hellos = candidates.filter((candidate) => candidate.saidHello);
  const revealed = candidates.filter((candidate) => !candidate.saidHello);
  const paid = billing.enabled;
  const left = status?.left ?? introsLeft;
  const canReveal = paid && billing.credit;

  function CandidateCard({ candidate, hello }: { candidate: Candidate; hello: boolean }) {
    const result = results[candidate.candidateId];
    if (result) return <article className={`${styles.card} ${styles.mutual}`} id={`result-${candidate.candidateId}`} tabIndex={-1} role="status">
      <div className={styles.cardHead}><Avatar name={candidate.blindAlias} /><div className={styles.who}><strong>{candidate.blindAlias}</strong><span>{result.status === "matched" ? "It’s mutual" : "Hello sent"}</span></div></div>
      <h3>{result.status === "matched" ? (whatsapp ? "It’s a match." : "Your chat is ready.") : "You said hello."}</h3>
      <p className={styles.desc}>{result.status === "matched" ? (whatsapp ? `You and ${candidate.blindAlias} both said hello. Get their WhatsApp number.` : `You and ${candidate.blindAlias} can start talking now.`) : (whatsapp ? "If they say hello back, you both get each other’s WhatsApp number." : "If they say hello back, a private chat opens.")}</p>
      <div className={styles.actions}>
        <button className={styles.ghost} type="button" onClick={() => dismiss(candidate.candidateId)}>Keep browsing</button>
        {result.status === "matched" ? <Link className={styles.cta} href={result.roomId ? `/chat/${encodeURIComponent(result.roomId)}` : "/chat"}>{whatsapp ? "Get WhatsApp number" : "Open chat"}</Link> : <span />}
      </div>
    </article>;
    const working = busy?.candidateId === candidate.candidateId;
    return <article className={styles.card} aria-busy={working}>
      <div className={styles.cardHead}><Avatar name={candidate.blindAlias} big={!hello} /><div className={styles.who}>{hello && <span className={styles.tag}>Likes you</span>}<strong>{candidate.blindAlias}</strong><span>{hello ? "Free to answer" : "New match"}</span></div></div>
      <p className={styles.desc}>{candidate.explanation}</p>
      {error?.candidateId === candidate.candidateId && <p className={styles.err} role="alert">{error.message}</p>}
      <div className={styles.actions}>
        <button className={styles.ghost} type="button" disabled={!!busy} onClick={() => choose(candidate.candidateId, "pass")}>{working && busy?.decision === "pass" ? "Skipping…" : hello ? "Skip" : "Skip"}</button>
        <button className={styles.cta} type="button" disabled={!!busy} onClick={() => choose(candidate.candidateId, "like")}>{working && busy?.decision === "like" ? "Sending…" : hello ? "Say hello back" : "Say hello"}</button>
      </div>
    </article>;
  }

  return <div className={styles.page}>
    <header className={styles.bar}><div className={styles.barIn}>
      <div className={styles.top}><Link href="/" className={styles.logo}><span className="brand-mark" aria-hidden="true" />Mystery Match</Link><form action={logout}><button className={styles.signOut} type="submit">Sign out</button></form></div>
      <nav className={styles.nav} aria-label="Main navigation">
        <Link className={`${styles.pill} ${styles.pillOn}`} href="/discover" aria-current="page">Discover</Link><Link className={styles.pill} href="/chat">{whatsapp ? "Matches" : "Chats"}</Link><Link className={styles.pill} href="/join?edit=1">Preferences</Link><Link className={styles.pill} href="/account">Account</Link>{isAdmin && <Link className={styles.pill} href="/admin">Admin</Link>}
        <span className={styles.spacer} />
        {paid && <span className={`${styles.badge} ${left === 0 ? styles.badgeEmpty : ""}`} aria-live="polite">{left === 0 ? "No intros left" : left === 1 ? "1 intro left" : `${left} intros left`}</span>}
      </nav>
    </div></header>

    <main className={styles.main}>
      {banner}
      {whatsapp && matches.length > 0 && <section aria-label="Your matches" style={{ display: "grid", gap: 10, margin: "0 0 18px" }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Your matches</h2>
        {matches.map((match) => <article className={`${styles.card} ${styles.mutual}`} key={match.id}>
          <div className={styles.cardHead}><Avatar name={match.alias} /><div className={styles.who}><strong>{match.alias}</strong><span>It’s a match</span></div></div>
          <div className={styles.actions}><span /><Link className={styles.cta} href={`/chat/${encodeURIComponent(match.id)}`}>Get WhatsApp number</Link></div>
        </article>)}
      </section>}
      <section className={styles.hero} aria-label="Your introductions">
        <p className={styles.hi}>Hi, {alias}</p>
        {candidates.length > 0 ? <>
          <h1>{hellos.length > 0 && revealed.length === 0 ? "Someone likes you" : "Your match"}</h1>
          <p className={styles.lede}>{hellos.length > 0 ? "Say hello back. It is free." : "Say hello if you like them."}</p>
        </> : !paid ? <>
          <h1>No new matches</h1>
          <p className={styles.lede}>Check back soon.</p>
        </> : canReveal ? <>
          <h1>Find your next match</h1>
          <p className={styles.lede}>1 intro = 1 new person.{notice ? ` Buy ${billing.priorityMin} or more together for a better chance and Priority.` : ""}</p>
          {notice && <p className={styles.finding} role="status"><span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>{notice}</p>}
          <div className={styles.heroActions}>
            <button className={styles.cta} disabled={revealing} onClick={() => void reveal()}>{revealing ? "Looking…" : notice ? "Check again" : "Find my match"}</button>
          </div>
        </> : <>
          <h1>Get an intro</h1>
          <p className={styles.lede}>1 intro = 1 new person. You have none left.</p>
          <div className={styles.heroActions}><Link className={styles.cta} href="/checkout">Buy intros</Link></div>
        </>}
        {candidates.length > 0 && notice && <p className={styles.finding} role="status">{notice}</p>}
      </section>

      {paid && status && <section className={styles.wallet} aria-label="Your intros and payments">
        <div className={styles.walletTop}>
          <div>
            <p className={styles.walletLabel}>Intros left</p>
            <p className={styles.walletBig}>{status.left}</p>
          </div>
          <Link className={styles.ghost} href="/checkout">Buy more intros</Link>
        </div>
        <dl className={styles.facts}>
          <div><dt>Bought</dt><dd>{status.bought}</dd></div>
          <div><dt>Used</dt><dd>{status.used}</dd></div>
          <div><dt>Chats</dt><dd>{status.openChats}</dd></div>
          <div><dt>Waiting</dt><dd>{status.waitingReplies}</dd></div>
        </dl>
        <div className={styles.money}>
          <div><strong>{billing.price} = 1 intro</strong><span>You only pay when you buy. No auto-pay.</span></div>
        </div>
        <p className={`${styles.prio} ${status.paidBought >= billing.priorityMin ? styles.prioOn : ""}`}>
          {status.paidBought >= billing.priorityMin
            ? "You have Priority. People see you first."
            : `Buy ${billing.priorityMin} or more intros together for a better chance and Priority. People see you first.`}
        </p>
      </section>}

      {!answered && <div className={styles.nudge}><span><strong>Get better matches.</strong> Answer a few quick questions and people who fit you show up first.</span><Link href="/join?edit=1">Answer now</Link></div>}

      {hellos.length > 0 && <section className={styles.section}><h2>They like you <span className={styles.count}>{hellos.length}</span></h2><div className={styles.cards}>{hellos.map((c) => <CandidateCard key={c.candidateId} candidate={c} hello />)}</div></section>}
      {revealed.length > 0 && <section className={styles.section}><h2>Your match</h2><div className={styles.cards}>{revealed.map((c) => <CandidateCard key={c.candidateId} candidate={c} hello={false} />)}</div></section>}

      {candidates.length === 0 && paid && left > 0 && <div className={styles.note}>No match yet. Your intros are safe.</div>}
      {candidates.length === 0 && !paid && <div className={`${styles.card} ${styles.empty}`}><span className={styles.rings} aria-hidden="true"><i /><i /></span><h2>No matches yet</h2><p>Check back soon.</p><Link className={styles.ghost} href="/join?edit=1">Review your preferences</Link></div>}

      {status && status.items.length > 0 && <section className={styles.section}><h2>Your past matches</h2><ul className={styles.list}>{status.items.map((item, index) => <li className={styles.item} key={index}>
        <Avatar name={item.alias ?? "?"} /><div className={styles.who}><strong>{item.alias ?? "Member left"}</strong><span>{new Date(item.revealedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></div>
        <span className={`${styles.chip} ${item.state === "chat" ? styles.chipChat : item.state === "waiting" ? styles.chipWait : ""}`}>{item.state === "chat" ? (whatsapp ? "Number ready" : "Chat open") : item.state === "waiting" ? "Waiting" : item.state === "passed" ? "Skipped" : "Not chosen"}</span>
      </li>)}</ul></section>}

      {paid && <details className={styles.how}><summary>How it works</summary><ol><li>1 intro shows you 1 new person.</li><li>You see only a nickname. Say hello or skip.</li><li>{whatsapp ? "They say hello too? You both get each other’s WhatsApp number." : "They say hello too? You can chat."}</li><li>If someone says hello to you first, replying is free.</li></ol></details>}
    </main>
  </div>;
}
