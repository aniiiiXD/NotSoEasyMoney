"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Candidate } from "@/lib/matching";
import styles from "../app.module.css";
import { useRouter } from "next/navigation";

type ChoiceResult = { status: "matched" | "pending"; roomId?: string };
type PendingChoice = { candidateId: string; decision: "like" | "pass" };

export default function Discovery({ alias, initial, logout, billing, isAdmin = false }: { alias: string; initial: Candidate[]; logout: () => Promise<void>; isAdmin?: boolean; billing: { enabled: boolean; credit: boolean; price: string } }) {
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
      <nav className={styles.appNav} aria-label="Main navigation"><Link href="/discover" aria-current="page">Discover</Link><Link href="/chat">Conversations</Link><Link href="/join?edit=1">Preferences</Link><Link href="/account">Account & support</Link>{isAdmin && <Link href="/admin">Admin</Link>}</nav>
    </header>
    <main className={styles.discovery}>
      <div className={styles.discoveryHeader}><p className={styles.kicker}>Your introductions</p><h1>Good to see you, {alias}.</h1><p>Get to know someone, one conversation at a time.</p></div>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {billing.enabled && candidates.length === 0 && <div className={styles.notice}>
        <p>Each payment unlocks one new person. No subscription and no guaranteed mutual match. Refreshing never charges you again.</p>
        {billing.credit ? <button className={styles.primary} disabled={revealing} onClick={() => void reveal()}>{revealing ? "Finding an introduction…" : "Reveal my paid introduction"}</button> : <Link className={styles.primary} href="/checkout">See a new person · {billing.price}</Link>}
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
      })}</div> : <div className={styles.empty}><div className={styles.emptyMark} aria-hidden="true"><span /><span /></div><h2>No introductions just yet.</h2><p>When someone with overlapping preferences joins, you’ll find them here.</p><Link className={styles.secondary} href="/join?edit=1">Review your preferences</Link></div>}
    </main>
  </div>;
}
