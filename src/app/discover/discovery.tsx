"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { IntroStatus } from "@/lib/credits";
import type { Candidate } from "@/lib/matching";
import styles from "../app.module.css";
import { useRouter } from "next/navigation";

type ChoiceResult = { status: "matched" | "pending"; roomId?: string };
type PendingChoice = { candidateId: string; decision: "like" | "pass" };

export default function Discovery({ alias, initial, logout, billing, isAdmin = false, introsLeft = 0, answered = true, status = null }: { alias: string; initial: Candidate[]; logout: () => Promise<void>; isAdmin?: boolean; introsLeft?: number; answered?: boolean; status?: IntroStatus | null; billing: { enabled: boolean; credit: boolean; price: string } }) {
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
      if (!body.candidates.length) setNotice("No new introductions right now. Your unused payment is saved for when someone eligible joins.");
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

  return <div className={styles.page}>
    <header className={styles.header}>
      <div className={styles.headerTop}><Link href="/" className={styles.wordmark}><span className="brand-mark" aria-hidden="true" />Mystery Match</Link><form action={logout}><button className={styles.signOut} type="submit">Sign out</button></form></div>
      <nav className={styles.appNav} aria-label="Main navigation"><Link href="/discover" aria-current="page">Discover</Link><Link href="/chat">Conversations</Link><Link href="/join?edit=1">Preferences</Link><Link href="/account">Account & support</Link>{isAdmin && <Link href="/admin">Admin</Link>}{billing.enabled && <span aria-live="polite" style={{ marginLeft: "auto", padding: "4px 12px", borderRadius: 999, background: introsLeft > 0 ? "#eaf4ed" : "#f0efec", color: introsLeft > 0 ? "#37664c" : "#5f5d59", fontSize: 13, fontWeight: 650 }}>{introsLeft === 0 ? "No intros left" : introsLeft === 1 ? "1 intro left" : `${introsLeft} intros left`}</span>}</nav>
    </header>
    <main className={styles.discovery}>
      <div className={styles.discoveryHeader}><p className={styles.kicker}>Your introductions</p><h1>Good to see you, {alias}.</h1><p>Get to know someone, one conversation at a time.</p></div>
      {!answered && <p className={styles.notice} role="status"><strong>Get better matches.</strong> Answer a few questions and people who fit you will show up first. <Link href="/join?edit=1">Answer now</Link></p>}
      {status && <section aria-label="My introductions" style={{ margin: "0 0 22px", padding: "18px 20px", border: "1px solid #e3e1dc", borderRadius: 10, background: "#fff" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>My introductions</h2>
        <div style={{ display: "flex", gap: 28, flexWrap: "wrap", marginBottom: 12 }}>
          <div><strong style={{ fontSize: 26 }}>{status.bought}</strong><div style={{ color: "#77736f", fontSize: 13 }}>Total intros</div></div>
          <div><strong style={{ fontSize: 26 }}>{status.used}</strong><div style={{ color: "#77736f", fontSize: 13 }}>Used</div></div>
          <div><strong style={{ fontSize: 26, color: status.left > 0 ? "#37664c" : "inherit" }}>{status.left}</strong><div style={{ color: "#77736f", fontSize: 13 }}>Left</div></div>
          <div><strong style={{ fontSize: 26 }}>{status.openChats}</strong><div style={{ color: "#77736f", fontSize: 13 }}>Chats open</div></div>
        </div>
        <p style={{ margin: "0 0 10px", fontWeight: 650 }}>{candidates.length > 0 ? "Someone is waiting for your answer below." : status.left > 0 ? "We’re searching for someone who fits you. Your intro is saved until we find them." : status.used === 0 ? "Get your first intro to meet someone." : status.waitingReplies > 0 ? `Waiting for ${status.waitingReplies} ${status.waitingReplies === 1 ? "person" : "people"} to reply to your hello.` : "Get another intro to meet someone new."}</p>
        {status.items.length > 0 && <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6, fontSize: 14 }}>{status.items.map((item, index) => <li key={index} style={{ display: "flex", justifyContent: "space-between", gap: 12, borderTop: "1px solid #eeece7", paddingTop: 6 }}>
          <span><strong>{item.alias ?? "Member left"}</strong> · {new Date(item.revealedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
          <span style={{ color: item.state === "chat" ? "#37664c" : "#5f5d59" }}>{item.state === "chat" ? "Chat open" : item.state === "waiting" ? "You said hello. Waiting for a reply" : item.state === "passed" ? "You passed" : "Not decided yet"}</span>
        </li>)}</ul>}
      </section>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {billing.enabled && <ol style={{ display: "grid", gap: 6, margin: "0 0 18px", paddingLeft: 20, color: "#5f5d59", fontSize: 14, lineHeight: 1.5 }}>
        <li>Use 1 intro to meet one person.</li>
        <li>You see only their nickname. Say hello.</li>
        <li>Both say hello? A private chat opens.</li>
      </ol>}
      {billing.enabled && candidates.length === 0 && <div className={styles.notice}>
        <p><strong>{introsLeft > 0 ? (introsLeft === 1 ? "You have 1 intro ready to use." : `You have ${introsLeft} intros ready to use.`) : `You have no intros left. Get one for ${billing.price}.`}</strong></p>
        <p>One person per payment. A match is not guaranteed. Unused intros stay saved. Refreshing never charges you again.</p>
        {billing.credit ? <button className={styles.primary} disabled={revealing} onClick={() => void reveal()}>{revealing ? "Finding someone…" : "Show my next person"}</button> : <Link className={styles.primary} href="/checkout">Get an intro · {billing.price}</Link>}
      </div>}
      {candidates.length > 0 ? <div className={styles.candidateGrid}>{candidates.map((candidate) => {
        const result = results[candidate.candidateId];
        if (result) return <article className={styles.candidate} id={`result-${candidate.candidateId}`} key={candidate.candidateId} tabIndex={-1} role="status">
          <p className={styles.candidateLabel}>{result.status === "matched" ? "It’s mutual" : "Interest saved"}</p>
          <h2>{result.status === "matched" ? "Your conversation is ready." : "You’ve said hello."}</h2>
          <p className={styles.candidateDescription}>{result.status === "matched" ? `You and ${candidate.blindAlias} can start talking.` : "If they choose you too, you’ll both get a conversation."}</p>
          <div className={styles.resultActions}>
            {result.status === "matched" && <Link className={styles.primary} href={result.roomId ? `/chat/${encodeURIComponent(result.roomId)}` : "/chat"}>Open conversation</Link>}
            <button className={styles.secondary} type="button" onClick={() => dismiss(candidate.candidateId)}>Keep browsing</button>
          </div>
        </article>;
        return <article className={styles.candidate} key={candidate.candidateId} aria-busy={busy?.candidateId === candidate.candidateId}>
          <p className={styles.candidateLabel}>A new introduction</p><h2>{candidate.blindAlias}</h2><p className={styles.candidateDescription}>{candidate.explanation}</p>
          {error?.candidateId === candidate.candidateId && <p className={styles.candidateError} role="alert">{error.message}</p>}
          <div className={styles.candidateActions}>
            <button type="button" disabled={!!busy} onClick={() => choose(candidate.candidateId, "pass")}>{busy?.candidateId === candidate.candidateId && busy.decision === "pass" ? "Passing…" : "Pass"}</button>
            <button type="button" disabled={!!busy} onClick={() => choose(candidate.candidateId, "like")}>{busy?.candidateId === candidate.candidateId && busy.decision === "like" ? "Sending…" : "Say hello"}</button>
          </div>
        </article>;
      })}</div> : <div className={styles.empty}><div className={styles.emptyMark} aria-hidden="true"><span /><span /></div><h2>No new person right now.</h2><p>{billing.enabled ? "Your paid intro is safe and stays saved. We’ll have someone for you when a good fit joins." : "When a good fit joins, you’ll find them here."}</p><Link className={styles.secondary} href="/join?edit=1">Review your preferences</Link></div>}
    </main>
  </div>;
}
