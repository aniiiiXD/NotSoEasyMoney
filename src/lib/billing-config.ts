export type PaymentMode = "test" | "live";
export type PaymentProvider = "razorpay" | "payu" | "upi" | "flowfinance";
export type Pack = { credits: number; amount: number; fixed?: boolean };
export class BillingError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

/** "1:2000,5:8000,10:15000" is credits:paise. */
export function parsePacks(value: string | undefined): Pack[] {
  const packs = (value?.trim() || "1:2000,5:8000,10:15000").split(",").map(part => {
    const [credits, amount] = part.trim().split(":");
    return { credits: Number(credits), amount: Number(amount) };
  });
  const seen = new Set<number>();
  for (const pack of packs) {
    if (!Number.isInteger(pack.credits) || pack.credits < 1 || pack.credits > 100 || !Number.isSafeInteger(pack.amount) || pack.amount < 100 || pack.amount > 10000000 || seen.has(pack.credits)) throw new BillingError("Payment pricing is not configured. Please contact support.", 503);
    seen.add(pack.credits);
  }
  return packs.sort((a, b) => a.credits - b.credits);
}

/** The first purchase is one fixed starter pack of this many intros. */
export const STARTER_CREDITS = 5;
export type Buyer = { gender?: string | null; bought?: boolean };
/**
 * First purchase: a starter pack of 5 intros, ₹200 (women ₹50). After that, extra intros are
 * ₹20 each. Env: DISCOVERY_STARTER_PAISE (20000), DISCOVERY_STARTER_WOMEN_PAISE (5000).
 */
export function starterPack(env: Record<string, string | undefined> = process.env, gender?: string | null): Pack {
  const raw = gender === "woman" ? env.DISCOVERY_STARTER_WOMEN_PAISE?.trim() || "5000" : env.DISCOVERY_STARTER_PAISE?.trim() || "20000";
  const amount = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(amount) || amount < 100 || amount > 10000000) throw new BillingError("Payment pricing is not configured. Please contact support.", 503);
  return { credits: STARTER_CREDITS, amount, fixed: true };
}

export function billingSettings(env: Record<string, string | undefined> = process.env, buyer: Buyer = {}) {
  const flag = env.DISCOVERY_PAYWALL_ENABLED?.trim().toLowerCase() || "false";
  if (!["true", "false"].includes(flag)) throw new BillingError("Payment access is temporarily unavailable.", 503);
  const enabled = flag === "true";
  const price = env.DISCOVERY_PRICE_PAISE?.trim() || "2000";
  const amount = Number(price);
  if (enabled && (!/^\d+$/.test(price) || !Number.isSafeInteger(amount) || amount < 100 || amount > 10000000)) throw new BillingError("Payment pricing is not configured. Please contact support.", 503);
  const requested = env.PAYMENT_PROVIDER?.trim().toLowerCase() || "razorpay";
  if (!["razorpay", "payu", "upi", "flowfinance"].includes(requested)) throw new BillingError("Payment access is temporarily unavailable.", 503);
  const provider = requested as PaymentProvider;
  if (provider === "flowfinance") {
    // Hosted checkout handled by Flow Finance (its Razorpay account). Mode
    // must be set by the operator to match Flow Finance's key mode.
    const mode: PaymentMode = env.FLOWFINANCE_MODE?.trim().toLowerCase() === "test" ? "test" : "live";
    const packs = enabled ? (buyer.bought ? [{ credits: 1, amount }] : [starterPack(env, buyer.gender)]) : [{ credits: 1, amount }];
    const configured = /^https?:\/\//.test(env.FLOWFINANCE_URL?.trim() || "") && (env.FLOWFINANCE_SHARED_SECRET?.trim().length ?? 0) >= 32;
    return { enabled, amount: packs[0].amount, perIntro: amount, currency: "INR", mode, configured, provider, packs } as const;
  }
  if (provider === "upi") {
    const packs = enabled ? (buyer.bought ? [{ credits: 1, amount }] : [starterPack(env, buyer.gender)]) : [{ credits: 1, amount }];
    const mode: PaymentMode = env.UPI_ENV?.trim().toLowerCase() === "live" ? "live" : "test";
    const configured = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{2,64}$/.test(env.UPI_VPA?.trim() || "") && (env.UPI_WEBHOOK_SECRET?.trim().length ?? 0) >= 16;
    return { enabled, amount: packs[0].amount, perIntro: amount, currency: "INR", mode, configured, provider, packs } as const;
  }
  if (provider === "payu") {
    const mode: PaymentMode = env.PAYU_ENV?.trim().toLowerCase() === "live" ? "live" : "test";
    const configured = /^[A-Za-z0-9]{3,40}$/.test(env.PAYU_KEY?.trim() || "") && Boolean(env.PAYU_SALT?.trim());
    return { enabled, amount, perIntro: amount, currency: "INR", mode, configured, provider, packs: [{ credits: 1, amount }] as Pack[] } as const;
  }
  const keyId = env.RAZORPAY_KEY_ID?.trim() || "";
  const mode: PaymentMode = keyId.startsWith("rzp_live_") ? "live" : "test";
  const configured = /^rzp_(test|live)_[a-zA-Z0-9]+$/.test(keyId) && Boolean(env.RAZORPAY_KEY_SECRET?.trim() && env.RAZORPAY_WEBHOOK_SECRET?.trim());
  return { enabled, amount, perIntro: amount, currency: "INR", mode, configured, provider, packs: [{ credits: 1, amount }] as Pack[] } as const;
}

export function formatPaymentAmount(amount: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount / 100);
}

/** Buying this many intros in total makes a member a Priority member: they are shown first to others. */
export const PRIORITY_MIN_INTROS = 4;
/** Most intros one payment can buy. */
export const MAX_INTROS_PER_ORDER = 50;

/**
 * Price for any quantity. The per-intro rate steps down at each configured pack size
 * ("1:2000,5:8000,10:15000" means ₹20 each, ₹16 each from 5, ₹15 each from 10).
 * Returns null for an invalid quantity.
 */
export function priceFor(packs: readonly Pack[], credits: number): Pack | null {
  if (packs.length === 0) return null;
  if (packs[0].fixed) return { credits: packs[0].credits, amount: packs[0].amount, fixed: true };
  if (!Number.isInteger(credits) || credits < 1 || credits > MAX_INTROS_PER_ORDER) return null;
  const tier = [...packs].sort((a, b) => a.credits - b.credits).filter(pack => pack.credits <= credits).at(-1) ?? [...packs].sort((a, b) => a.credits - b.credits)[0];
  return { credits, amount: Math.round(tier.amount / tier.credits) * credits };
}
