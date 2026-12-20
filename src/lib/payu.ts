import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { billingSettings, BillingError, type PaymentMode } from "./billing-config.ts";
import { createPaymentStore, type GatewayPayment, type PaymentStore, type StoredOrder } from "./payment-store.ts";
import { isSameOrigin, readBytesWithLimit, readJsonWithLimit, RequestBodyTooLarge } from "./request.ts";

export type PayuConfig = { key: string; salt: string; mode: PaymentMode };
/** Gateway truth about one transaction, as reported by PayU's verify_payment API. */
export type PayuTransaction = { found: boolean; mihpayid: string; status: string; unmappedStatus: string; amountPaise: number | null };

const SECURE = { test: "https://test.payu.in", live: "https://secure.payu.in" } as const;
const INFO = { test: "https://test.payu.in", live: "https://info.payu.in" } as const;

export function getPayuConfig(env: Record<string, string | undefined> = process.env): PayuConfig {
  const key = env.PAYU_KEY?.trim();
  const salt = env.PAYU_SALT?.trim();
  if (!key || !salt) throw new BillingError("Payments are not configured yet. Your profile is saved; please try again later.", 503);
  return { key, salt, mode: env.PAYU_ENV?.trim().toLowerCase() === "live" ? "live" : "test" };
}

const sha512 = (value: string) => createHash("sha512").update(value).digest("hex");

/** sha512(key|txnid|amount|productinfo|firstname|email|udf1..udf5||||||SALT) */
export function requestHash(config: PayuConfig, f: { txnid: string; amount: string; productinfo: string; firstname: string; email: string }): string {
  return sha512([config.key, f.txnid, f.amount, f.productinfo, f.firstname, f.email, "", "", "", "", "", "", "", "", "", "", config.salt].join("|"));
}

/** sha512([additional_charges|]SALT|status||||||udf5..udf1|email|firstname|productinfo|amount|txnid|key) */
export function responseHash(salt: string, key: string, r: Record<string, string>): string {
  const parts = [salt, r.status ?? "", "", "", "", "", "", r.udf5 ?? "", r.udf4 ?? "", r.udf3 ?? "", r.udf2 ?? "", r.udf1 ?? "", r.email ?? "", r.firstname ?? "", r.productinfo ?? "", r.amount ?? "", r.txnid ?? "", key];
  if (r.additionalCharges) parts.unshift(r.additionalCharges);
  return sha512(parts.join("|"));
}

function hexEqual(expected: string, actual: string | undefined): boolean {
  return typeof actual === "string" && /^[a-f0-9]{128}$/i.test(actual) && timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual.toLowerCase(), "hex"));
}

export function verifyResponseHash(config: PayuConfig, r: Record<string, string>): boolean {
  return r.key === config.key && hexEqual(responseHash(config.salt, config.key, r), r.hash);
}

export function paiseToRupees(paise: number): string { return (paise / 100).toFixed(2); }
function rupeesToPaise(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
}

export function newTransactionId(): string { return `pu${randomBytes(11).toString("hex")}`; }

/** Ask PayU what really happened to a transaction. Never trust a browser's claim. */
export async function fetchPayuTransaction(config: PayuConfig, txnid: string, fetcher: typeof fetch = fetch): Promise<PayuTransaction> {
  const body = new URLSearchParams({ key: config.key, command: "verify_payment", var1: txnid, hash: sha512(`${config.key}|verify_payment|${txnid}|${config.salt}`) });
  const response = await fetcher(`${INFO[config.mode]}/merchant/postservice?form=2`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body, signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error("PayU verification failed");
  const data = await response.json() as { transaction_details?: Record<string, Record<string, unknown>> };
  const detail = data.transaction_details?.[txnid];
  if (!detail || detail.mihpayid === "Not Found" || typeof detail.mihpayid !== "string" && typeof detail.mihpayid !== "number") {
    return { found: false, mihpayid: "", status: "", unmappedStatus: "", amountPaise: null };
  }
  return {
    found: true, mihpayid: String(detail.mihpayid), status: String(detail.status ?? "").toLowerCase(),
    unmappedStatus: String(detail.unmappedstatus ?? "").toLowerCase(), amountPaise: rupeesToPaise(detail.amt ?? detail.transaction_amount),
  };
}

/** Turn PayU's verdict into the app's payment record. Refunds are terminal and never downgraded. */
export function toGatewayPayment(txnid: string, order: StoredOrder, tx: PayuTransaction): GatewayPayment | null {
  if (!tx.found) return null;
  if (tx.amountPaise !== order.amount) throw new BillingError("Payment details do not match this checkout.", 400);
  const refunded = tx.unmappedStatus.includes("refund");
  const paid = tx.status === "success" && ["captured", "auth"].includes(tx.unmappedStatus) || refunded;
  const failed = ["failure", "failed", "usercancelled", "dropped", "bounced"].includes(tx.status) || ["failed", "usercancelled", "dropped", "bounced"].includes(tx.unmappedStatus);
  return {
    id: tx.mihpayid, order_id: txnid, amount: order.amount, currency: order.currency,
    status: refunded ? "refunded" : paid ? "captured" : failed ? "failed" : "created",
    captured: paid, amount_refunded: refunded ? order.amount : 0,
  };
}

function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } }); }
function failure(error: unknown): Response {
  if (error instanceof BillingError) return json({ error: error.message }, error.status);
  if (error instanceof RequestBodyTooLarge) return json({ error: "Payment request is too large." }, 413);
  return json({ error: "Payment service is unavailable. Please try again." }, 500);
}

const TXN = /^pu[a-f0-9]{22}$/;

export function createPayuHandlers(dependencies: {
  getConfig?: () => PayuConfig;
  getSettings?: typeof billingSettings;
  getUserId?: (request: Request) => Promise<string | null>;
  store?: PaymentStore;
  fetchTransaction?: (config: PayuConfig, txnid: string) => Promise<PayuTransaction>;
  origin?: () => string;
} = {}) {
  const config = dependencies.getConfig ?? getPayuConfig;
  const settings = dependencies.getSettings ?? billingSettings;
  const store = dependencies.store ?? createPaymentStore();
  const user = dependencies.getUserId ?? (async () => null);
  const lookup = dependencies.fetchTransaction ?? ((c: PayuConfig, id: string) => fetchPayuTransaction(c, id));
  const origin = dependencies.origin ?? (() => process.env.APP_URL || "");

  async function signedIn(request: Request) {
    const userId = await user(request);
    if (!userId) throw new BillingError("Sign in to continue.", 401);
    return userId;
  }
  /** Ask PayU, then record the outcome. Returns the stored order. */
  async function reconcile(order: StoredOrder, c: PayuConfig): Promise<StoredOrder | null> {
    const payment = toGatewayPayment(order.order_id, order, await lookup(c, order.order_id));
    return payment ? store.applyPayment(payment, order.mode) : order;
  }
  function publicOrigin(): URL {
    const base = new URL(origin());
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
    if ((base.protocol !== "https:" && !(base.protocol === "http:" && loopback)) || base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new BillingError("The public payment URL is not configured.", 503);
    return base;
  }
  async function readForm(request: Request): Promise<Record<string, string>> {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await readBytesWithLimit(request, 32768));
    const out: Record<string, string> = {};
    for (const [k, v] of new URLSearchParams(text)) if (!(k in out)) out[k] = v;
    return out;
  }
  /** Shared by the browser return and the server webhook: verify the signature, then ask PayU. */
  async function applySignedResult(form: Record<string, string>): Promise<StoredOrder | null> {
    const c = config();
    if (!verifyResponseHash(c, form)) throw new BillingError("Invalid payment signature.", 400);
    if (!TXN.test(form.txnid || "")) throw new BillingError("Unexpected transaction.", 400);
    const order = await store.getOrder(form.txnid);
    if (!order || order.provider !== "payu" || order.key_id !== c.key) return null;
    return reconcile(order, c);
  }

  return {
    /** Start a checkout: returns the signed fields the browser posts to PayU. */
    async createOrder(request: Request): Promise<Response> {
      try {
        const userId = await signedIn(request);
        if (!isSameOrigin(request)) throw new BillingError("Invalid request origin.", 403);
        let body: unknown;
        try { body = await readJsonWithLimit(request, 2048); } catch (e) { if (e instanceof RequestBodyTooLarge) throw e; throw new BillingError("Invalid payment request.", 400); }
        const { email, phone } = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
        const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
        const cleanPhone = typeof phone === "string" ? phone.replace(/[\s-]/g, "").replace(/^\+?91/, "") : "";
        if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 254) throw new BillingError("Enter a valid email address for your payment receipt.", 400);
        if (!/^[6-9]\d{9}$/.test(cleanPhone)) throw new BillingError("Enter a valid 10-digit Indian mobile number.", 400);
        const item = settings();
        if (!item.enabled) throw new BillingError("Paid introductions are not enabled.", 403);
        if (item.provider !== "payu") throw new BillingError("Paid introductions are not enabled.", 403);
        const c = config();
        const base = publicOrigin();
        if (await store.hasAccess(userId, item.mode)) return json({ already_paid: true });
        const pending = await store.pendingOrder(userId, c.key);
        if (pending) {
          const settled = await reconcile(pending, c);
          if (settled?.status === "paid") return json({ already_paid: true });
          // PayU wants a fresh transaction ID per attempt; a late success still credits the old one.
          await store.failPending(userId, c.key);
        }
        const order = await store.createOrder(userId, { keyId: c.key, mode: item.mode, amount: item.amount, currency: "INR", provider: "payu" },
          async () => ({ id: newTransactionId(), amount: item.amount, currency: "INR" }));
        if (!order) return json({ already_paid: true });
        const fields = {
          key: c.key, txnid: order.order_id, amount: paiseToRupees(order.amount), productinfo: "One new introduction", firstname: "Member",
          email: cleanEmail, phone: cleanPhone, surl: new URL("/api/payments/payu/return", base).href, furl: new URL("/api/payments/payu/return", base).href,
        };
        return json({ action: `${SECURE[c.mode]}/_payment`, fields: { ...fields, hash: requestHash(c, fields) } });
      } catch (error) { return failure(error); }
    },

    /** The browser lands here after paying. It carries no login cookie, so trust only the signature and PayU's own record. */
    async browserReturn(request: Request): Promise<Response> {
      let outcome: "success" | "failed" | "pending" = "pending";
      try {
        const order = await applySignedResult(await readForm(request));
        outcome = order?.status === "paid" ? "success" : order?.status === "failed" ? "failed" : "pending";
      } catch { outcome = "pending"; }
      return new Response(null, { status: 303, headers: { Location: new URL(`/checkout?payment=${outcome}`, publicOrigin()).href, "Cache-Control": "no-store" } });
    },

    /** PayU's server-to-server notification. Same checks as the browser return. */
    async webhook(request: Request): Promise<Response> {
      try {
        const order = await applySignedResult(await readForm(request));
        return json({ received: true, ignored: !order });
      } catch (error) { return failure(error); }
    },

    async checkStatus(request: Request): Promise<Response> {
      try {
        const userId = await signedIn(request);
        const item = settings();
        if (!item.enabled) return json({ access: true, enabled: false });
        if (await store.hasAccess(userId, item.mode)) return json({ access: true, enabled: true, status: "paid" });
        const c = config();
        const pending = await store.pendingOrder(userId, c.key);
        if (pending) await reconcile(pending, c);
        return json({ access: await store.hasAccess(userId, item.mode), enabled: true, status: pending ? (await store.getOrder(pending.order_id, userId))?.status : undefined });
      } catch (error) { return failure(error); }
    },
  };
}
