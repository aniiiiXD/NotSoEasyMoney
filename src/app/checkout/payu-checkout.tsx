"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../app.module.css";

type Start = { action?: string; fields?: Record<string, string>; already_paid?: boolean; error?: string };

export default function PayuCheckout({ configured, testMode, price, notice }: { configured: boolean; testMode: boolean; price: string; notice?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(
    notice === "failed" ? "That payment didn’t go through. You haven’t been charged for an introduction; you can try again."
      : notice === "pending" ? "We haven’t had confirmation of your payment yet. If you paid, wait a moment and check the status below." : "");
  const locked = useRef(false);
  const email = useRef<HTMLInputElement>(null);
  const phone = useRef<HTMLInputElement>(null);

  async function post(path: string, body: unknown) {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not complete your request.");
    return data;
  }
  function release() { locked.current = false; setBusy(false); }
  function openIntroductions() { router.replace("/discover"); router.refresh(); }

  async function pay(event: React.FormEvent) {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const start: Start = await post("/api/payments/payu/create", { email: email.current?.value ?? "", phone: phone.current?.value ?? "" });
      if (start.already_paid) { openIntroductions(); release(); return; }
      if (!start.action || !start.fields) throw new Error("Could not start checkout.");
      setMessage("Taking you to PayU…");
      const form = document.createElement("form");
      form.method = "POST"; form.action = start.action;
      for (const [name, value] of Object.entries(start.fields)) {
        const input = document.createElement("input");
        input.type = "hidden"; input.name = name; input.value = value;
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
    } catch (cause) { setMessage(""); setError(cause instanceof Error ? cause.message : "Could not open checkout."); release(); }
  }
  async function checkStatus() {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(""); setMessage("Checking payment status…");
    try {
      const data = await post("/api/payments/payu/status", {});
      if (data.access) openIntroductions();
      else setMessage("No completed payment yet. If you’ve paid, allow a moment for confirmation and check again. Your profile is saved.");
    } catch (cause) { setMessage(""); setError(cause instanceof Error ? cause.message : "Could not check payment status."); }
    finally { release(); }
  }

  return <>
    {!configured && <p className={styles.notice} role="status">Payments are not available yet. Your profile is saved; please check back later.</p>}
    <form onSubmit={pay} className={styles.paymentActions} style={{ display: "grid", gap: 12 }}>
      <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Email for your receipt
        <input ref={email} type="email" name="email" autoComplete="email" required maxLength={254} disabled={!configured || busy} style={{ minHeight: 44, padding: "0 12px", border: "1px solid #dededb", borderRadius: 5, font: "inherit" }} />
      </label>
      <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>Mobile number
        <input ref={phone} type="tel" name="phone" autoComplete="tel-national" inputMode="numeric" required maxLength={16} placeholder="10-digit mobile number" disabled={!configured || busy} style={{ minHeight: 44, padding: "0 12px", border: "1px solid #dededb", borderRadius: 5, font: "inherit" }} />
      </label>
      <p className={styles.helper}>PayU requires these to process your payment. We pass them to PayU and do not store them.</p>
      <button className={styles.primary} type="submit" disabled={!configured || busy}>{busy ? "Please wait…" : `Pay ${price}${testMode ? " · test mode" : ""}`}</button>
      <button className={styles.secondary} type="button" disabled={!configured || busy} onClick={() => void checkStatus()}>Already paid? Check status</button>
    </form>
    {message && <p className={styles.notice} role="status">{message}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </>;
}
