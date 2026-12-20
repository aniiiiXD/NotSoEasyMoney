// Flow Finance hosted-checkout client.
//
// Mystery Match never touches Razorpay credentials in this mode: it creates a
// signed intent on Flow Finance, sends the browser to Flow Finance's checkout
// page, and grants the credit only from a signed server-to-server webhook or a
// signed status query — never from the browser redirect, which is UX only.
//
// Signing scheme (must match Flow Finance's externalCheckoutService):
//   partner -> FF:  X-FF-Signature = HMAC_SHA256(secret, `${timestamp}.${body}`)
//   FF -> partner:  X-FF-Signature = HMAC_SHA256(secret, body)          (webhook)
//   FF redirect:    sig = HMAC_SHA256(secret, `${orderId}|${status}|${t}`)
import { createHmac, timingSafeEqual } from "node:crypto";
import { BillingError } from "./billing-config.ts";

export type FlowFinanceConfig = { url: string; secret: string };

export function flowFinanceConfig(): FlowFinanceConfig | null {
  const url = process.env.FLOWFINANCE_URL?.trim().replace(/\/+$/, "") || "";
  const secret = process.env.FLOWFINANCE_SHARED_SECRET?.trim() || "";
  if (!url || !/^https?:\/\//.test(url) || secret.length < 32) return null;
  return { url, secret };
}

function ffHeaders(secret: string, body: string): Record<string, string> {
  const timestamp = String(Date.now());
  return {
    "content-type": "application/json",
    "x-ff-timestamp": timestamp,
    "x-ff-signature": createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex"),
  };
}

export type FFIntent = { checkout_url: string; external_order_id: string; razorpay_order_id: string; amount: number; currency: string; status: string };

/** Server-to-server: register the intent and get a hosted checkout URL. */
export async function ffCreateIntent(cfg: FlowFinanceConfig, input: {
  external_order_id: string; amount: number; credits: number;
  description: string; callback_url: string; webhook_url: string;
}): Promise<FFIntent> {
  const body = JSON.stringify(input);
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/api/external/orders`, { method: "POST", headers: ffHeaders(cfg.secret, body), body, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new BillingError("Flow Finance checkout is unreachable. Please try again.", 503);
  }
  const data = await res.json().catch(() => ({})) as Partial<FFIntent> & { error?: string };
  if (!res.ok || !data.checkout_url || !data.razorpay_order_id) {
    throw new BillingError(data.error || "Flow Finance checkout is unavailable. Please try again.", res.status === 409 ? 409 : 503);
  }
  return data as FFIntent;
}

export type FFStatus = {
  external_order_id: string; status: "created" | "paid" | "failed" | "refunded";
  amount: number; currency: string; credits: number;
  razorpay_order_id: string | null; razorpay_payment_id: string | null; paid_at: string | null;
};

/** Server-to-server: current money state of one intent. */
export async function ffGetStatus(cfg: FlowFinanceConfig, externalOrderId: string): Promise<FFStatus | null> {
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/api/external/orders/${encodeURIComponent(externalOrderId)}`, {
      headers: ffHeaders(cfg.secret, ""),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new BillingError("Flow Finance checkout is unreachable. Please try again.", 503);
  }
  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({})) as Partial<FFStatus> & { error?: string };
  if (!res.ok) throw new BillingError(data.error || "Could not check payment status.", 503);
  return data as FFStatus;
}

/** Webhook: HMAC over the exact raw body, timestamp within ±5 minutes. */
export function ffVerifyWebhook(cfg: FlowFinanceConfig, rawBody: string, timestamp: string | null, signature: string | null): boolean {
  if (!timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) return false;
  const expected = createHmac("sha256", cfg.secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(signature, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Browser redirect verification — UX only, never used to grant a credit. */
export function ffVerifyRedirect(cfg: FlowFinanceConfig, params: URLSearchParams): { externalOrderId: string; status: string } | null {
  const externalOrderId = params.get("external_order_id") || "";
  const status = params.get("status") || "";
  const t = params.get("t") || "";
  const sig = params.get("sig") || "";
  if (!externalOrderId || !status || !t || !sig) return null;
  const ts = Number(t);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 10 * 60 * 1000) return null;
  const expected = createHmac("sha256", cfg.secret).update(`${externalOrderId}|${status}|${t}`).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(sig, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { externalOrderId, status };
}
