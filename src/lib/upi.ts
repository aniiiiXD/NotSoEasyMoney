import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";
import QRCode from "qrcode";
import { buyerOf } from "./member-gender.ts";
import { type Buyer, billingSettings, BillingError, priceFor, type PaymentMode } from "./billing-config.ts";
import { getDb, withTransaction } from "./db.ts";
import { createPaymentStore, type PaymentStore, type StoredOrder } from "./payment-store.ts";
import { isSameOrigin, readBytesWithLimit, readJsonWithLimit, RequestBodyTooLarge } from "./request.ts";

const KEY_ID = "upi";
const UTR = /^\d{12}$/;

export type UpiConfig = { vpa: string; payee: string; secret: string };
export function getUpiConfig(env: Record<string, string | undefined> = process.env): UpiConfig {
  const vpa = env.UPI_VPA?.trim();
  const secret = env.UPI_WEBHOOK_SECRET?.trim();
  if (!vpa || !secret) throw new BillingError("Payments are not configured yet. Your profile is saved; please try again later.", 503);
  return { vpa, secret, payee: env.UPI_PAYEE_NAME?.trim() || "Mystery Match" };
}

export function paiseToRupees(paise: number): string { return (paise / 100).toFixed(2); }

export function upiLink(config: UpiConfig, amountPaise: number, note: string): string {
  return `upi://pay?pa=${encodeURIComponent(config.vpa)}&pn=${encodeURIComponent(config.payee)}&am=${paiseToRupees(amountPaise)}&cu=INR&tn=${encodeURIComponent(note)}`;
}

/**
 * Read a bank credit alert. Only the amount and the 12-digit UPI reference are
 * kept; the message text is never stored. Debits and anything else are ignored.
 */
export function parseCreditSms(text: unknown): { amountPaise: number; utr: string } | null {
  if (typeof text !== "string" || text.length < 10 || text.length > 2000) return null;
  if (!/credit/i.test(text) || /debit/i.test(text)) return null;
  const amount = /(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(text);
  if (!amount) return null;
  const value = Number(amount[1].replaceAll(",", ""));
  if (!Number.isFinite(value) || value <= 0 || value > 1e7) return null;
  const labelled = /(?:UPI|UTR|Ref)[^0-9]{0,24}(\d{12})(?!\d)/i.exec(text);
  const loose = [...new Set(text.match(/(?<!\d)\d{12}(?!\d)/g) ?? [])];
  const utr = labelled?.[1] ?? (loose.length === 1 ? loose[0] : null);
  return utr ? { amountPaise: Math.round(value * 100), utr } : null;
}

/** How long a payable amount is reserved for one member. Late payments fall to manual review. */
export const HOLD_MINUTES = 30;

/** The price plus 1-99 paise that no other open order uses, or null when all are taken. */
export function pickAmount(base: number, taken: ReadonlySet<number>, random: () => number = Math.random): number | null {
  const free: number[] = [];
  for (let paise = 1; paise <= 99; paise++) if (!taken.has(base + paise)) free.push(base + paise);
  return free.length ? free[Math.min(free.length - 1, Math.floor(random() * free.length))] : null;
}

export type SubmitResult = "submitted" | "paid" | "duplicate" | "not_found" | "closed";
export type CreditResult = "paid" | "stored" | "duplicate" | "mismatch";

export type UpiRepo = {
  hasAccess(userId: string, mode: PaymentMode): Promise<boolean>;
  awaitingOrder(userId: string): Promise<StoredOrder | null>;
  startOrder(userId: string, mode: PaymentMode, pack: { credits: number; amount: number }): Promise<StoredOrder | null>;
  submitUtr(userId: string, orderId: string, utr: string): Promise<SubmitResult>;
  recordCredit(credit: { utr: string; amountPaise: number }): Promise<CreditResult>;
  status(userId: string): Promise<string | undefined>;
};

export function createUpiRepo(database: () => Pool = getDb, store: PaymentStore = createPaymentStore(database)): UpiRepo & {
  listAwaiting(): Promise<Array<{ order_id: string; user_id: string; amount: number; credits: number; upi_utr: string; utr_submitted_at: string }>>;
  listUnmatchedCredits(): Promise<Array<{ utr: string; amount: number; received_at: string }>>;
  approve(orderId: string): Promise<boolean>;
  reject(orderId: string): Promise<boolean>;
} {
  async function markPaid(order: StoredOrder, utr: string) {
    await store.applyPayment({ id: utr, order_id: order.order_id, amount: order.amount, currency: order.currency, status: "captured", captured: true, amount_refunded: 0 }, order.mode);
  }
  return {
    hasAccess: (userId, mode) => store.hasAccess(userId, mode),
    async awaitingOrder(userId) {
      return (await database().query<StoredOrder>("SELECT * FROM payment_orders WHERE user_id = $1 AND provider = 'upi' AND status = 'authorized' AND upi_utr IS NOT NULL ORDER BY created_at DESC LIMIT 1", [userId])).rows[0] ?? null;
    },
    async startOrder(userId, mode, pack) {
      // Release amounts whose hold has run out, so they can be reused.
      await database().query(`UPDATE payment_orders SET status = 'failed', updated_at = now()
        WHERE provider = 'upi' AND status = 'created' AND upi_utr IS NULL AND created_at < now() - make_interval(mins => $1)`, [HOLD_MINUTES]);
      // Refreshing the page must keep the same QR: the member may already have paid it.
      const open = (await database().query<StoredOrder>(`SELECT * FROM payment_orders WHERE user_id = $1 AND provider = 'upi' AND mode = $2
        AND status = 'created' AND upi_utr IS NULL AND credits = $3 AND amount > $4 AND amount < $4 + 100 ORDER BY created_at DESC LIMIT 1`, [userId, mode, pack.credits, pack.amount])).rows[0];
      if (open) return open;
      for (let attempt = 0; attempt < 8; attempt++) {
        const taken = new Set((await database().query<{ amount: number }>(`SELECT amount FROM payment_orders WHERE provider = 'upi' AND status IN ('created', 'authorized') AND amount > $1 AND amount < $1 + 100`, [pack.amount])).rows.map(row => row.amount));
        const amount = pickAmount(pack.amount, taken);
        if (amount === null) throw new BillingError("Checkout is very busy right now. Please try again in a few minutes.", 503);
        try {
          return await store.createOrder(userId, { keyId: KEY_ID, mode, amount, currency: "INR", provider: "upi", credits: pack.credits },
            async () => ({ id: `up${randomBytes(11).toString("hex")}`, amount, currency: "INR" }));
        } catch (error) {
          if ((error as { code?: string })?.code !== "23505") throw error; // someone took that amount a moment ago
        }
      }
      throw new BillingError("Checkout is very busy right now. Please try again in a few minutes.", 503);
    },
    async submitUtr(userId, orderId, utr) {
      const outcome = await withTransaction(database(), async (client): Promise<{ result: SubmitResult; order?: StoredOrder }> => {
        const order = (await client.query<StoredOrder>("SELECT * FROM payment_orders WHERE order_id = $1 AND user_id = $2 AND provider = 'upi' FOR UPDATE", [orderId, userId])).rows[0];
        if (!order) return { result: "not_found" };
        if (order.status === "paid") return { result: "paid" };
        if (order.status !== "created" && order.status !== "authorized") return { result: "closed" };
        try {
          await client.query("UPDATE payment_orders SET upi_utr = $2, utr_submitted_at = now(), status = 'authorized', updated_at = now() WHERE order_id = $1", [orderId, utr]);
        } catch (error) {
          if ((error as { code?: string })?.code === "23505") return { result: "duplicate" };
          throw error;
        }
        const credit = (await client.query<{ amount: number }>("SELECT amount FROM upi_credits WHERE utr = $1 AND order_id IS NULL FOR UPDATE", [utr])).rows[0];
        if (credit && credit.amount === order.amount) {
          await client.query("UPDATE upi_credits SET order_id = $2 WHERE utr = $1", [utr, orderId]);
          return { result: "paid", order };
        }
        return { result: "submitted" };
      });
      if (outcome.result === "paid" && outcome.order) await markPaid(outcome.order, utr);
      return outcome.result;
    },
    async recordCredit({ utr, amountPaise }) {
      const outcome = await withTransaction(database(), async (client): Promise<{ result: CreditResult; order?: StoredOrder }> => {
        const inserted = await client.query("INSERT INTO upi_credits (utr, amount) VALUES ($1, $2) ON CONFLICT (utr) DO NOTHING RETURNING utr", [utr, amountPaise]);
        if (!inserted.rowCount) return { result: "duplicate" };
        let order = (await client.query<StoredOrder>("SELECT * FROM payment_orders WHERE upi_utr = $1 AND provider = 'upi' FOR UPDATE", [utr])).rows[0];
        if (!order) {
          // No reference number from the member: the unique amount identifies the payer.
          order = (await client.query<StoredOrder>(`SELECT * FROM payment_orders WHERE provider = 'upi' AND status = 'created' AND upi_utr IS NULL AND amount = $1
            AND created_at > now() - make_interval(mins => $2) FOR UPDATE`, [amountPaise, HOLD_MINUTES + 15])).rows[0];
          if (order) await client.query("UPDATE payment_orders SET upi_utr = $2, utr_submitted_at = now(), status = 'authorized', updated_at = now() WHERE order_id = $1", [order.order_id, utr]);
        }
        if (!order || (order.status !== "created" && order.status !== "authorized")) return { result: "stored" };
        if (order.amount !== amountPaise) return { result: "mismatch" };
        await client.query("UPDATE upi_credits SET order_id = $2 WHERE utr = $1", [utr, order.order_id]);
        return { result: "paid", order };
      });
      if (outcome.result === "paid" && outcome.order) await markPaid(outcome.order, utr);
      return outcome.result;
    },
    async status(userId) {
      return (await database().query<{ status: string }>("SELECT status FROM payment_orders WHERE user_id = $1 AND provider = 'upi' ORDER BY created_at DESC LIMIT 1", [userId])).rows[0]?.status;
    },
    async listAwaiting() {
      return (await database().query("SELECT order_id, user_id, amount, credits, upi_utr, utr_submitted_at FROM payment_orders WHERE provider = 'upi' AND status = 'authorized' AND upi_utr IS NOT NULL ORDER BY utr_submitted_at")).rows;
    },
    async listUnmatchedCredits() {
      return (await database().query("SELECT utr, amount, received_at FROM upi_credits WHERE order_id IS NULL AND received_at > now() - interval '14 days' ORDER BY received_at DESC LIMIT 50")).rows;
    },
    /** Manual approval after the operator has seen the money in the bank app. */
    async approve(orderId) {
      const order = (await database().query<StoredOrder & { upi_utr: string }>("SELECT * FROM payment_orders WHERE order_id = $1 AND provider = 'upi' AND status = 'authorized' AND upi_utr IS NOT NULL", [orderId])).rows[0];
      if (!order) return false;
      await markPaid(order, order.upi_utr);
      await database().query("UPDATE upi_credits SET order_id = $2 WHERE utr = $1 AND order_id IS NULL", [order.upi_utr, orderId]);
      return true;
    },
    async reject(orderId) {
      return Boolean((await database().query("UPDATE payment_orders SET status = 'failed', updated_at = now() WHERE order_id = $1 AND provider = 'upi' AND status IN ('created', 'authorized')", [orderId])).rowCount);
    },
  };
}

function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } }); }
function failure(error: unknown): Response {
  if (error instanceof BillingError) return json({ error: error.message }, error.status);
  if (error instanceof RequestBodyTooLarge) return json({ error: "Request is too large." }, 413);
  return json({ error: "Payment service is unavailable. Please try again." }, 500);
}
function sameSecret(expected: string, given: string | null): boolean {
  if (!given) return false;
  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(given).digest();
  return timingSafeEqual(a, b);
}

export function createUpiHandlers(dependencies: {
  getConfig?: () => UpiConfig;
  getSettings?: typeof billingSettings;
  getBuyer?: (userId: string) => Promise<Buyer>;
  getUserId?: (request: Request) => Promise<string | null>;
  repo?: UpiRepo;
  renderQr?: (link: string) => Promise<string>;
} = {}) {
  const config = dependencies.getConfig ?? getUpiConfig;
  const settings = dependencies.getSettings ?? billingSettings;
  const buyerFor = dependencies.getBuyer ?? buyerOf;
  const repo = dependencies.repo ?? createUpiRepo();
  const user = dependencies.getUserId ?? (async () => null);
  const renderQr = dependencies.renderQr ?? ((link: string) => QRCode.toDataURL(link, { margin: 1, width: 320 }));

  async function signedIn(request: Request) {
    const userId = await user(request);
    if (!userId) throw new BillingError("Sign in to continue.", 401);
    return userId;
  }
  async function body(request: Request): Promise<Record<string, unknown>> {
    if (!isSameOrigin(request)) throw new BillingError("Invalid request origin.", 403);
    let parsed: unknown;
    try { parsed = await readJsonWithLimit(request, 2048); } catch (error) { if (error instanceof RequestBodyTooLarge) throw error; throw new BillingError("Invalid payment request.", 400); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new BillingError("Invalid payment request.", 400);
    return parsed as Record<string, unknown>;
  }
  function active() {
    const item = settings();
    if (!item.enabled || item.provider !== "upi") throw new BillingError("Paid introductions are not enabled.", 403);
    if (!item.configured) throw new BillingError("Payments are not configured yet. Your profile is saved; please try again later.", 503);
    return item;
  }

  return {
    async createOrder(request: Request): Promise<Response> {
      try {
        const userId = await signedIn(request);
        const input = await body(request);
        const item = active();
        const priced = settings(process.env, await buyerFor(userId));
        const cfg = config();
        const pack = priceFor(priced.packs, Number(input.credits));
        if (!pack) throw new BillingError("Choose between 1 and 50 intros.", 400);
        const waiting = await repo.awaitingOrder(userId);
        if (waiting) return json({ pending: true, order_id: waiting.order_id });
        const order = await repo.startOrder(userId, item.mode, pack);
        if (!order) return json({ already_paid: true });
        const link = upiLink(cfg, order.amount, order.order_id);
        return json({ order_id: order.order_id, credits: order.credits ?? pack.credits, amount: order.amount, vpa: cfg.vpa, payee: cfg.payee, upi_link: link, qr: await renderQr(link), hold_minutes: HOLD_MINUTES });
      } catch (error) { return failure(error); }
    },

    async submit(request: Request): Promise<Response> {
      try {
        const userId = await signedIn(request);
        const input = await body(request);
        active();
        const orderId = typeof input.order_id === "string" ? input.order_id : "";
        const utr = typeof input.utr === "string" ? input.utr.replace(/\s/g, "") : "";
        if (!/^up[a-f0-9]{22}$/.test(orderId)) throw new BillingError("Unknown order.", 404);
        if (!UTR.test(utr)) throw new BillingError("Enter the 12-digit UPI reference number (UTR) from your payment.", 400);
        const result = await repo.submitUtr(userId, orderId, utr);
        if (result === "not_found") throw new BillingError("Unknown order.", 404);
        if (result === "closed") throw new BillingError("This order is closed. Start a new payment.", 409);
        if (result === "duplicate") throw new BillingError("That reference number has already been used.", 409);
        return json({ status: result === "paid" ? "paid" : "awaiting_confirmation" });
      } catch (error) { return failure(error); }
    },

    /** Bank credit alerts forwarded from the operator's phone. Authenticated by a shared secret. */
    async inbound(request: Request): Promise<Response> {
      try {
        const cfg = config();
        const raw = new TextDecoder("utf-8").decode(await readBytesWithLimit(request, 8192));
        let text: unknown = raw;
        let bodySecret: unknown;
        try {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          bodySecret = parsed.secret;
          text = parsed.text ?? parsed.message ?? parsed.body ?? parsed.sms ?? parsed.content;
        } catch { /* plain text body */ }
        // Forwarder apps differ: accept the secret as a header, a ?key= on the URL, or a "secret" field.
        const given = request.headers.get("x-upi-secret") ?? new URL(request.url).searchParams.get("key") ?? (typeof bodySecret === "string" ? bodySecret : null);
        if (!sameSecret(cfg.secret, given)) throw new BillingError("Unauthorized.", 401);
        const credit = parseCreditSms(text);
        if (!credit) return json({ received: true, ignored: true });
        return json({ received: true, result: await repo.recordCredit(credit) });
      } catch (error) { return failure(error); }
    },

    async checkStatus(request: Request): Promise<Response> {
      try {
        const userId = await signedIn(request);
        if (!isSameOrigin(request)) throw new BillingError("Invalid request origin.", 403);
        const item = settings();
        if (!item.enabled) return json({ access: true, enabled: false });
        // Holding unused intros must not make an unpaid top-up look paid: go by the latest UPI order.
        const latest = await repo.status(userId);
        const access = latest === "paid" || (latest === undefined && await repo.hasAccess(userId, item.mode));
        return json({ access, enabled: true, status: access ? "paid" : latest });
      } catch (error) { return failure(error); }
    },
  };
}

/** Exact account IDs (google:… or password:…) allowed to confirm UPI payments by hand. */
export function isUpiAdmin(userId: unknown, env: Record<string, string | undefined> = process.env): boolean {
  if (typeof userId !== "string" || !userId || userId.length > 512) return false;
  return `${env.UPI_ADMIN_USER_IDS ?? ""},${env.ADMIN_USER_IDS ?? ""}`.split(",").map(id => id.trim()).filter(Boolean).includes(userId);
}
