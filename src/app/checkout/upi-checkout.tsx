"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../app.module.css";

type Pack = { credits: number; amount: number; price: string };
type Started = { hold_minutes: number; order_id: string; credits: number; amount: number; vpa: string; payee: string; upi_link: string; qr: string };

export default function UpiCheckout({ configured, testMode, packs }: { configured: boolean; testMode: boolean; packs: Pack[] }) {
  const router = useRouter();
  const [credits, setCredits] = useState(packs.length > 1 ? packs[1].credits : packs[0].credits);
  const [started, setStarted] = useState<Started | null>(null);
  const [utr, setUtr] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const locked = useRef(false);

  async function post(path: string, body: unknown) {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not complete your request.");
    return data;
  }
  function openIntroductions() { router.replace("/discover"); router.refresh(); }

  useEffect(() => {
    if (!waiting && !started) return;
    const timer = setInterval(async () => {
      try { const data = await post("/api/payments/upi/status", {}); if (data.access) openIntroductions(); } catch { /* keep waiting */ }
    }, 6000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, started]);

  async function start() {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const data = await post("/api/payments/upi/create", { credits });
      if (data.already_paid) { openIntroductions(); return; }
      if (data.pending) { setWaiting(true); setMessage("Your payment is being confirmed. This page will update by itself."); return; }
      setStarted(data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start payment."); }
    finally { locked.current = false; setBusy(false); }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!started || locked.current) return;
    locked.current = true; setBusy(true); setError("");
    try {
      const data = await post("/api/payments/upi/submit", { order_id: started.order_id, utr });
      if (data.status === "paid") { openIntroductions(); return; }
      setWaiting(true); setMessage("Thanks. We’re confirming your payment, which usually takes a minute or two. This page will update by itself.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not submit your reference number."); }
    finally { locked.current = false; setBusy(false); }
  }

  const rupees = (paise: number) => `₹${(paise / 100).toFixed(paise % 100 ? 2 : 0)}`;
  if (!configured) return <p className={styles.notice} role="status">Payments are not available yet. Your profile is saved; please check back later.</p>;

  return <>
    {!started && !waiting && <div style={{ display: "grid", gap: 10 }}>
      {packs.map(pack => <label key={pack.credits} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", border: `1px solid ${credits === pack.credits ? "#625b81" : "#dededb"}`, borderRadius: 8, background: "#fff", cursor: "pointer" }}>
        <input type="radio" name="pack" checked={credits === pack.credits} onChange={() => setCredits(pack.credits)} />
        <span style={{ flex: 1, fontWeight: 650 }}>{pack.credits === 1 ? "1 introduction" : `${pack.credits} introductions`}</span>
        <span>{pack.price}{pack.credits > 1 && <small style={{ color: "#77736f" }}> · {rupees(Math.round(pack.amount / pack.credits))} each</small>}</span>
      </label>)}
      <button className={styles.primary} type="button" onClick={() => void start()} disabled={busy}>{busy ? "Please wait…" : `Pay with UPI${testMode ? " · test mode" : ""}`}</button>
    </div>}

    {started && !waiting && <div style={{ display: "grid", gap: 14, justifyItems: "center", textAlign: "center" }}>
      <p style={{ margin: 0, fontWeight: 650 }}>Pay {rupees(started.amount)} to {started.payee}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={started.qr} alt="UPI QR code" width={240} height={240} style={{ borderRadius: 8, border: "1px solid #e8e6e1" }} />
      <a className={styles.secondary} href={started.upi_link} style={{ textDecoration: "none", textAlign: "center" }}>Open in my UPI app</a>
      <p className={styles.helper}>Or pay to <strong>{started.vpa}</strong>. Pay exactly <strong>{rupees(started.amount)}</strong>, since the paise identify your payment. This page unlocks by itself within a minute or two of paying, and the amount is reserved for {started.hold_minutes} minutes.</p>
      <details style={{ width: "100%", textAlign: "left" }}>
        <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Paid, but nothing unlocked?</summary>
        <form onSubmit={submit} style={{ display: "grid", gap: 10, marginTop: 10 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Enter the 12-digit UPI reference (UTR) from your payment
            <input value={utr} onChange={event => setUtr(event.target.value)} inputMode="numeric" autoComplete="off" required minLength={12} maxLength={16} placeholder="e.g. 428012345678" style={{ minHeight: 44, padding: "0 12px", border: "1px solid #dededb", borderRadius: 5, font: "inherit" }} />
          </label>
          <button className={styles.primary} type="submit" disabled={busy}>{busy ? "Please wait…" : "Submit reference"}</button>
        </form>
      </details>
    </div>}

    {message && <p className={styles.notice} role="status">{message}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </>;
}
