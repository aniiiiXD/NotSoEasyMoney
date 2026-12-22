"use client";

import { MAX_INTROS_PER_ORDER, PRIORITY_MIN_INTROS, formatPaymentAmount, priceFor, type Pack } from "@/lib/billing-config";
import styles from "./intro-picker.module.css";

/** Pick any number of intros. Shows exactly what will be charged, once. */
export default function IntroPicker({ packs, credits, onChange, disabled = false, paidBought = 0 }: {
  packs: Pack[]; credits: number; onChange: (credits: number) => void; disabled?: boolean; paidBought?: number;
}) {
  const priced = priceFor(packs, credits) ?? priceFor(packs, 1)!;
  if (packs[0].fixed) return <div className={styles.box}>
    <div className={styles.sum} aria-live="polite">
      <div className={styles.line}><span>Starter pack · {packs[0].credits} intros</span><span>{formatPaymentAmount(packs[0].amount)}</span></div>
      <div className={styles.total}><span>You pay today</span><strong>{formatPaymentAmount(packs[0].amount)}</strong></div>
      <p className={styles.note}>1 intro = 1 new person. You pay once. No auto-pay. Unused intros stay.</p>
    </div>
    <p className={styles.priority}>You also get Priority. Better chance, people see you first.</p>
  </div>;
  const one = priceFor(packs, 1)!;
  const each = Math.round(priced.amount / priced.credits);
  const saved = one.amount * priced.credits - priced.amount;
  const clamp = (n: number) => Math.min(MAX_INTROS_PER_ORDER, Math.max(1, Math.floor(Number.isFinite(n) ? n : 1)));
  const presets = [1, PRIORITY_MIN_INTROS, 10];
  const total = paidBought + priced.credits;
  const missing = PRIORITY_MIN_INTROS - total;
  return <div className={styles.box}>
    <div className={styles.row}>
      <span className={styles.label}>How many intros?</span>
      <div className={styles.stepper}>
        <button type="button" aria-label="One less" disabled={disabled || credits <= 1} onClick={() => onChange(clamp(credits - 1))}>−</button>
        <input aria-label="Number of intros" inputMode="numeric" value={credits} disabled={disabled} onChange={(event) => onChange(clamp(Number(event.target.value.replace(/\D/g, ""))))} />
        <button type="button" aria-label="One more" disabled={disabled || credits >= MAX_INTROS_PER_ORDER} onClick={() => onChange(clamp(credits + 1))}>+</button>
      </div>
    </div>
    <div className={styles.presets} role="group" aria-label="Quick picks">
      {presets.map((n) => <button key={n} type="button" disabled={disabled} className={`${styles.preset} ${credits === n ? styles.presetOn : ""}`} onClick={() => onChange(n)}>
        {n} {n === 1 ? "intro" : "intros"}{n === PRIORITY_MIN_INTROS && <span className={styles.tag}>Priority</span>}
      </button>)}
    </div>
    <div className={styles.sum} aria-live="polite">
      <div className={styles.line}><span>{priced.credits} {priced.credits === 1 ? "intro" : "intros"} × {formatPaymentAmount(each)}</span><span>{formatPaymentAmount(priced.amount)}</span></div>
      {saved > 0 && <div className={styles.line}><span>Bulk saving</span><span>− {formatPaymentAmount(saved)}</span></div>}
      <div className={styles.total}><span>You pay today</span><strong>{formatPaymentAmount(priced.amount)}</strong></div>
      <p className={styles.note}>1 intro = 1 new person. You pay once. No auto-pay. Unused intros stay.</p>
    </div>
    <p className={`${styles.priority} ${missing > 0 ? styles.priorityOff : ""}`}>
      {missing > 0 ? `Buy ${missing} more for Priority. Better chance, people see you first.` : "You get Priority. Better chance, people see you first."}
    </p>
  </div>;
}
