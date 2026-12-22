"use client";
import { useEffect, useState } from "react";

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function subscribe(key: string): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const sub = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
    const response = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
    return response.ok;
  } catch { return false; }
}

export default function PushPrompt() {
  const [show, setShow] = useState(false);
  const [note, setNote] = useState("");
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  useEffect(() => {
    if (!key || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    const timer = setTimeout(() => {
      if (Notification.permission === "default" && !localStorage.getItem("mm-push-dismissed")) setShow(true);
      // Keep an existing subscription fresh.
      if (Notification.permission === "granted") void subscribe(key);
    }, 800);
    return () => clearTimeout(timer);
  }, [key]);

  async function turnOn() {
    localStorage.setItem("mm-push-dismissed", "1");
    setShow(false);
    if ((await Notification.requestPermission()) !== "granted") return;
    setNote((await subscribe(key!)) ? "Done. We will ping you." : "Could not turn on alerts in this browser.");
  }

  if (note) return <p role="status" style={{ margin: "0 0 14px", color: "#2f5d50" }}>{note}</p>;
  if (!show) return null;
  return <div role="dialog" aria-modal="true" aria-label="Turn on alerts" style={{ position: "fixed", inset: 0, zIndex: 50, display: "grid", placeItems: "center", background: "rgba(0,0,0,.35)", padding: 20 }}>
    <div style={{ maxWidth: 360, background: "#fff", borderRadius: 10, padding: 22, display: "grid", gap: 12 }}>
      <strong style={{ fontSize: 18 }}>Get a ping when it happens</strong>
      <span style={{ color: "#5d625f" }}>We will tell you when someone says hello or you match. No spam. You can turn it off in your browser any time.</span>
      <span style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button type="button" onClick={() => { localStorage.setItem("mm-push-dismissed", "1"); setShow(false); }} style={{ minHeight: 40, padding: "0 14px", border: "1px solid #cfd6d2", borderRadius: 6, background: "#fff", font: "inherit" }}>Not now</button>
        <button type="button" onClick={() => void turnOn()} style={{ minHeight: 40, padding: "0 16px", border: 0, borderRadius: 6, background: "#2f5d50", color: "#fff", font: "inherit", fontWeight: 600 }}>Turn on</button>
      </span>
    </div>
  </div>;
}
