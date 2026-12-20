import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { billingSettings } from "../src/lib/billing-config.ts";
import { createPayuHandlers, requestHash, responseHash, toGatewayPayment, verifyResponseHash, type PayuConfig, type PayuTransaction } from "../src/lib/payu.ts";
import type { PaymentStore, StoredOrder } from "../src/lib/payment-store.ts";

const config: PayuConfig = { key: "TESTKEY1", salt: "disposable-salt", mode: "test" };
const sha512 = (value: string) => createHash("sha512").update(value).digest("hex");
const txnid = "pu0123456789abcdef012345";
const env = { PAYMENT_PROVIDER: "payu", PAYU_KEY: config.key, PAYU_SALT: config.salt, DISCOVERY_PAYWALL_ENABLED: "true", DISCOVERY_PRICE_PAISE: "2000" };

function order(patch: Partial<StoredOrder> = {}): StoredOrder {
  return { order_id: txnid, user_id: "google:owner", key_id: config.key, mode: "test", amount: 2000, currency: "INR", status: "created", payment_id: null, amount_refunded: 0, provider: "payu", ...patch };
}

test("request hash follows PayU's documented field order", () => {
  const f = { txnid, amount: "20.00", productinfo: "One new introduction", firstname: "Member", email: "a@b.co" };
  assert.equal(requestHash(config, f), sha512(`${config.key}|${txnid}|20.00|One new introduction|Member|a@b.co|||||||||||${config.salt}`));
});

test("response hash is the documented reverse order and detects any tampering", () => {
  const r: Record<string, string> = { key: config.key, txnid, amount: "20.00", productinfo: "One new introduction", firstname: "Member", email: "a@b.co", status: "success", udf1: "", udf2: "", udf3: "", udf4: "", udf5: "" };
  assert.equal(responseHash(config.salt, config.key, r), sha512(`${config.salt}|success|||||||||||a@b.co|Member|One new introduction|20.00|${txnid}|${config.key}`));
  const signed = { ...r, hash: responseHash(config.salt, config.key, r) };
  assert.equal(verifyResponseHash(config, signed), true);
  assert.equal(verifyResponseHash(config, { ...signed, amount: "1.00" }), false);
  assert.equal(verifyResponseHash(config, { ...signed, status: "failure" }), false);
  assert.equal(verifyResponseHash(config, { ...signed, key: "OTHER" }), false);
  assert.equal(verifyResponseHash(config, { ...signed, hash: "" }), false);
  assert.equal(verifyResponseHash(config, { ...signed, hash: "zz".repeat(64) }), false);
  const unsigned: Record<string, string> = { ...signed };
  delete unsigned.hash;
  assert.equal(verifyResponseHash(config, unsigned), false);
  const charged = { ...r, additionalCharges: "1.50" };
  assert.equal(verifyResponseHash(config, { ...charged, hash: sha512(`1.50|${config.salt}|success|||||||||||a@b.co|Member|One new introduction|20.00|${txnid}|${config.key}`) }), true);
});

test("PayU's own record decides what the payment is", () => {
  const tx = (patch: Partial<PayuTransaction>): PayuTransaction => ({ found: true, mihpayid: "403993715524069222", status: "success", unmappedStatus: "captured", amountPaise: 2000, ...patch });
  assert.deepEqual(toGatewayPayment(txnid, order(), tx({})), { id: "403993715524069222", order_id: txnid, amount: 2000, currency: "INR", status: "captured", captured: true, amount_refunded: 0 });
  assert.equal(toGatewayPayment(txnid, order(), tx({ found: false })), null);
  assert.equal(toGatewayPayment(txnid, order(), tx({ status: "failure", unmappedStatus: "failed" }))?.status, "failed");
  assert.equal(toGatewayPayment(txnid, order(), tx({ status: "pending", unmappedStatus: "pending" }))?.captured, false);
  assert.equal(toGatewayPayment(txnid, order(), tx({ unmappedStatus: "refunded" }))?.status, "refunded");
  assert.throws(() => toGatewayPayment(txnid, order(), tx({ amountPaise: 100 })), /do not match/);
  assert.throws(() => toGatewayPayment(txnid, order(), tx({ amountPaise: null })), /do not match/);
});

test("PayU provider settings are separate from Razorpay and fail closed", () => {
  const s = billingSettings(env);
  assert.deepEqual([s.provider, s.mode, s.configured], ["payu", "test", true]);
  assert.equal(billingSettings({ ...env, PAYU_ENV: "live" }).mode, "live");
  assert.equal(billingSettings({ ...env, PAYU_SALT: "" }).configured, false);
  assert.equal(billingSettings({ ...env, PAYU_KEY: "bad key!" }).configured, false);
  assert.equal(billingSettings({}).provider, "razorpay");
  assert.throws(() => billingSettings({ PAYMENT_PROVIDER: "paypal" }));
});

function fixture(options: { tx?: PayuTransaction; pending?: StoredOrder | null; settings?: Record<string, string> } = {}) {
  const calls = { applied: [] as unknown[], failPending: 0, created: 0, lookups: 0 };
  let current: StoredOrder | null = order();
  const store: PaymentStore = {
    async hasAccess() { return false; },
    async pendingOrder() { return options.pending ?? null; },
    async getOrder(id, owner) { return current && id === current.order_id && (!owner || owner === current.user_id) ? current : null; },
    async getOrderByReceipt() { return current; },
    async createOrder(_user, item, create) { calls.created++; assert.equal(item.provider, "payu"); assert.equal(item.amount, 2000); const made = await create("r"); assert.match(made.id, /^pu[a-f0-9]{22}$/); return order({ order_id: made.id }); },
    async failPending() { calls.failPending++; },
    async applyPayment(payment) { calls.applied.push(payment); current = { ...order(), status: payment.status === "captured" ? "paid" : "failed" }; return current; },
  };
  const handlers = createPayuHandlers({
    store, getConfig: () => config, origin: () => "https://pay.example.test",
    getUserId: async () => "google:owner",
    getSettings: () => billingSettings({ ...env, ...options.settings }),
    fetchTransaction: async () => { calls.lookups++; return options.tx ?? { found: true, mihpayid: "403993715524069222", status: "success", unmappedStatus: "captured", amountPaise: 2000 }; },
  });
  return { handlers, calls, setOrder: (o: StoredOrder | null) => { current = o; } };
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  const origin = "https://pay.example.test";
  return new Request(`${origin}${path}`, { method: "POST", headers: { host: "pay.example.test", origin, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
}
function signedForm(patch: Record<string, string> = {}) {
  const r: Record<string, string> = { key: config.key, txnid, amount: "20.00", productinfo: "One new introduction", firstname: "Member", email: "a@b.co", status: "success", udf1: "", udf2: "", udf3: "", udf4: "", udf5: "", ...patch };
  r.hash = patch.hash ?? responseHash(config.salt, config.key, r);
  return new Request("https://pay.example.test/api/payments/payu/return", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(r).toString() });
}

test("checkout start returns signed fields built from the server's price", async () => {
  const { handlers, calls } = fixture();
  const response = await handlers.createOrder(post("/api/payments/payu/create", { email: "Buyer@Example.com", phone: "+91 98765-43210", amount: 1 }));
  assert.equal(response.status, 200);
  const data = await response.json() as { action: string; fields: Record<string, string> };
  assert.equal(data.action, "https://test.payu.in/_payment");
  assert.equal(data.fields.amount, "20.00");
  assert.equal(data.fields.email, "buyer@example.com");
  assert.equal(data.fields.phone, "9876543210");
  assert.equal(data.fields.surl, "https://pay.example.test/api/payments/payu/return");
  assert.equal(data.fields.hash, requestHash(config, data.fields as never));
  assert.equal(JSON.stringify(data).includes(config.salt), false);
  assert.equal(calls.created, 1);
});

test("live mode posts to PayU's production endpoint", async () => {
  const h = createPayuHandlers({ store: fixture().handlers && ({ async hasAccess() { return false; }, async pendingOrder() { return null; }, async getOrder() { return null; }, async getOrderByReceipt() { return null; }, async failPending() {}, async applyPayment() { return null; }, async createOrder(_u, _i, create) { const m = await create("r"); return order({ order_id: m.id, mode: "live" }); } }) as PaymentStore,
    getConfig: () => ({ ...config, mode: "live" }), origin: () => "https://pay.example.test", getUserId: async () => "google:owner", getSettings: () => billingSettings({ ...env, PAYU_ENV: "live" }) });
  const data = await (await h.createOrder(post("/api/payments/payu/create", { email: "a@b.co", phone: "9876543210" }))).json() as { action: string };
  assert.equal(data.action, "https://secure.payu.in/_payment");
});

test("checkout start refuses bad input, other origins, signed-out users and other providers", async () => {
  const { handlers } = fixture();
  assert.equal((await handlers.createOrder(post("/api/payments/payu/create", { email: "nope", phone: "9876543210" }))).status, 400);
  assert.equal((await handlers.createOrder(post("/api/payments/payu/create", { email: "a@b.co", phone: "12345" }))).status, 400);
  assert.equal((await handlers.createOrder(post("/api/payments/payu/create", { email: "a@b.co", phone: "9876543210" }, { origin: "https://evil.test" }))).status, 403);
  const razorpay = fixture({ settings: { PAYMENT_PROVIDER: "razorpay" } });
  assert.equal((await razorpay.handlers.createOrder(post("/api/payments/payu/create", { email: "a@b.co", phone: "9876543210" }))).status, 403);
  const off = fixture({ settings: { DISCOVERY_PAYWALL_ENABLED: "false" } });
  assert.equal((await off.handlers.createOrder(post("/api/payments/payu/create", { email: "a@b.co", phone: "9876543210" }))).status, 403);
  const signedOut = createPayuHandlers({ getUserId: async () => null, store: fixture().handlers && ({} as PaymentStore), getConfig: () => config, getSettings: () => billingSettings(env) });
  assert.equal((await signedOut.createOrder(post("/api/payments/payu/create", { email: "a@b.co", phone: "9876543210" }))).status, 401);
});

test("an abandoned unpaid attempt is retired before a fresh transaction starts", async () => {
  const { handlers, calls } = fixture({ pending: order({ order_id: "pu" + "a".repeat(22) }), tx: { found: false, mihpayid: "", status: "", unmappedStatus: "", amountPaise: null } });
  const response = await handlers.createOrder(post("/api/payments/payu/create", { email: "a@b.co", phone: "9876543210" }));
  assert.equal(response.status, 200);
  assert.equal(calls.failPending, 1);
  assert.equal(calls.created, 1);
});

test("a signed success is confirmed with PayU before access is granted", async () => {
  const { handlers, calls } = fixture();
  const response = await handlers.browserReturn(signedForm());
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "https://pay.example.test/checkout?payment=success");
  assert.equal(calls.lookups, 1);
  assert.equal(calls.applied.length, 1);
});

test("a forged success is ignored: bad signature, wrong key, or PayU says it did not happen", async () => {
  for (const patch of [{ hash: "0".repeat(128) }, { key: "ATTACKER" }] as Record<string, string>[]) {
    const { handlers, calls } = fixture();
    const response = await handlers.browserReturn(signedForm(patch));
    assert.equal(response.headers.get("location"), "https://pay.example.test/checkout?payment=pending");
    assert.equal(calls.applied.length + calls.lookups, 0);
  }
  const unpaid = fixture({ tx: { found: false, mihpayid: "", status: "", unmappedStatus: "", amountPaise: null } });
  const response = await unpaid.handlers.browserReturn(signedForm());
  assert.equal(response.headers.get("location"), "https://pay.example.test/checkout?payment=pending");
  assert.equal(unpaid.calls.applied.length, 0);
});

test("a signed response cannot pay for a different amount than the order", async () => {
  const { handlers, calls } = fixture({ tx: { found: true, mihpayid: "1", status: "success", unmappedStatus: "captured", amountPaise: 100 } });
  const response = await handlers.browserReturn(signedForm());
  assert.equal(response.headers.get("location"), "https://pay.example.test/checkout?payment=pending");
  assert.equal(calls.applied.length, 0);
});

test("a signed failure sends the member back to try again", async () => {
  const { handlers } = fixture({ tx: { found: true, mihpayid: "2", status: "failure", unmappedStatus: "failed", amountPaise: 2000 } });
  const response = await handlers.browserReturn(signedForm({ status: "failure" }));
  assert.equal(response.headers.get("location"), "https://pay.example.test/checkout?payment=failed");
});

test("webhooks reject bad signatures and unknown transactions", async () => {
  const { handlers, calls } = fixture();
  assert.equal((await handlers.webhook(signedForm({ hash: "0".repeat(128) }))).status, 400);
  assert.equal(calls.applied.length, 0);
  const good = await handlers.webhook(signedForm());
  assert.equal(good.status, 200);
  assert.deepEqual(await good.json(), { received: true, ignored: false });
  const unknown = fixture();
  unknown.setOrder(null);
  assert.deepEqual(await (await unknown.handlers.webhook(signedForm())).json(), { received: true, ignored: true });
  const malformed = signedForm({ txnid: "../etc/passwd" });
  assert.equal((await handlers.webhook(malformed)).status, 400);
});
