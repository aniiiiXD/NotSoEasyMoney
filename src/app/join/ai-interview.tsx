"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { OPENING } from "@/lib/interview-text";
import type { PersonalityAnswers } from "@/lib/personality";
import styles from "../app.module.css";

type Turn = { role: "user" | "assistant"; content: string };

export default function AiInterview({ onDone, onCancel }: { onDone: (answers: PersonalityAnswers) => void; onCancel: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([{ role: "assistant", content: OPENING }]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState<PersonalityAnswers | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [turns, busy]);

  async function send() {
    const content = text.trim();
    if (!content || busy) return;
    const next: Turn[] = [...turns, { role: "user", content }];
    setTurns(next); setText(""); setBusy(true); setError("");
    try {
      const response = await fetch("/api/interview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next }) });
      const body = await response.json();
      if (!response.ok) { setError(body.error ?? "Something went wrong."); setTurns(turns); setText(content); return; }
      setTurns([...next, { role: "assistant", content: body.reply }]);
      if (body.done) setFinished(body.answers);
    } catch {
      setError("Could not connect. Please try again."); setTurns(turns); setText(content);
    } finally { setBusy(false); }
  }

  return <section className={styles.formSection} aria-labelledby="ai-title">
    <div className={styles.intro}>
      <p className={styles.kicker}>Talk instead of a quiz</p>
      <h1 id="ai-title">Chat with our matchmaker.</h1>
      <p>A short chat so it can understand you, then it matches you. What you type here is sent to our AI provider (Hyde) to work out your answers. Don’t share your name, phone or socials. <Link href="/privacy" target="_blank">Privacy</Link></p>
    </div>
    <div role="log" aria-live="polite" style={{ display: "grid", gap: 10, maxHeight: 360, overflowY: "auto", padding: 4 }}>
      {turns.map((turn, index) => <p key={index} style={{ margin: 0, padding: "10px 14px", borderRadius: 14, maxWidth: "85%", lineHeight: 1.5, whiteSpace: "pre-wrap", justifySelf: turn.role === "user" ? "end" : "start", background: turn.role === "user" ? "#292927" : "#f0efec", color: turn.role === "user" ? "#fff" : "#242423" }}>{turn.content}</p>)}
      {busy && <p style={{ margin: 0, color: "#77736f" }}>Thinking…</p>}
      <div ref={endRef} />
    </div>
    {error && <div className={styles.error} role="alert"><p>{error}</p></div>}
    {finished ? <div className={styles.submitRow}><button className={styles.primary} type="button" onClick={() => onDone(finished)}>See my answers</button></div> : <>
      <label className={styles.field}>Your reply<textarea rows={3} maxLength={600} value={text} disabled={busy} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} placeholder="Type here…" /></label>
      <div className={styles.submitRow}>
        <button className={styles.backButton} type="button" onClick={onCancel}>Use the quiz instead</button>
        <button className={styles.primary} type="button" disabled={busy || !text.trim()} onClick={() => void send()}>Send</button>
      </div>
    </>}
  </section>;
}
