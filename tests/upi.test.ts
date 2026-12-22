import assert from "node:assert/strict";
import test from "node:test";
import { billingSettings, parsePacks } from "../src/lib/billing-config.ts";
import { createUpiHandlers, isUpiAdmin, parseCreditSms, pickAmount, upiLink, type UpiConfig, type UpiRepo } from "../src/lib/upi.ts";
import type { StoredOrder } from "../src/lib/payment-store.ts";

const config: UpiConfig = { vpa: "shop@okbank", payee: "Mystery Match", secret: "a-long-shared-secret-123" };
const env = { PAYMENT_PROVIDER: "upi", UPI_VPA: "shop@okbank", UPI_WEBHOOK_SECRET: "a-long-shared-secret-123", DISCOVERY_PAYWALL_ENABLED: "true" };

test("credit alerts yield only an amount and a 12-digit UPI reference", () => {
  assert.deepEqual(parseCreditSms("Rs.80.00 credited to HDFC Bank A/c XX1234 on 20-12-26 by a/c linked to VPA friend@okaxis (UPI Ref No 628012345678)"), { amountPaise: 8000, utr: "628012345678" });
  assert.deepEqual(parseCreditSms("Credit Alert! INR 1,500.50 received from VPA a@b UPI:428012345678 on 20Dec"), { amountPaise: 150050, utr: "428012345678" });
  assert.deepEqual(parseCreditSms("₹20 credited. Ref: 111122223333"), { amountPaise: 2000, utr: "111122223333" });
});

test("debits, OTPs, and ambiguous or oversized messages are ignored", () => {
  for (const text of [
    "Rs.80.00 debited from a/c XX1234 UPI Ref 628012345678",
    "Your OTP is 123456. Do not share it.",
    "Rs.80.00 credited to a/c. Call 9876543210 and 123456789012 and 210987654321",
    "Rs.80.00 credited, no reference here",
    "x".repeat(2500), "short", 42, null,
  ]) assert.equal(parseCreditSms(text), null);
});

test("packs are parsed, sorted and validated", () => {
  assert.deepEqual(parsePacks(undefined).map(p => p.credits), [1, 5, 10]);
  assert.deepEqual(parsePacks("10:15000, 1:2000"), [{ credits: 1, amount: 2000 }, { credits: 10, amount: 15000 }]);
  for (const bad of ["5", "0:2000", "5:50", "5:2000,5:3000", "101:2000", "a:b", "1:2000.5"]) assert.throws(() => parsePacks(bad));
});

test("UPI provider settings need a valid UPI ID and a long shared secret", () => {
  const ok = billingSettings(env);
  assert.deepEqual([ok.provider, ok.configured, ok.mode, ok.packs.length], ["upi", true, "test", 1]);
  assert.equal(billingSettings({ ...env, UPI_VPA: "not a vpa" }).configured, false);
  assert.equal(billingSettings({ ...env, UPI_WEBHOOK_SECRET: "short" }).configured, false);
  assert.equal(billingSettings({ ...env, UPI_ENV: "live" }).mode, "live");
  assert.throws(() => billingSettings({ ...env, DISCOVERY_STARTER_PAISE: "garbage" }));
});

test("the UPI link carries the exact amount and the order as the note", () => {
  const link = upiLink(config, 8000, "up0123456789abcdef012345");
  assert.match(link, /^upi:\/\/pay\?pa=shop%40okbank&pn=Mystery%20Match&am=80\.00&cu=INR&tn=up0123456789abcdef012345$/);
});

function order(patch: Partial<StoredOrder> = {}): StoredOrder {
  return { order_id: "up0123456789abcdef012345", user_id: "google:owner", key_id: "upi", mode: "test", amount: 8000, currency: "INR", status: "created", payment_id: null, amount_refunded: 0, provider: "upi", credits: 5, ...patch };
}
function fixture(options: { access?: boolean; awaiting?: StoredOrder | null; submit?: string; credit?: string; settings?: Record<string, string>; userId?: string | null; gender?: string; bought?: boolean } = {}) {
  const calls = { started: [] as unknown[], submitted: [] as unknown[], credits: [] as unknown[] };
  const repo: UpiRepo = {
    async hasAccess() { return options.access ?? false; },
    async awaitingOrder() { return options.awaiting ?? null; },
    async startOrder(_u, _m, pack) { calls.started.push(pack); return order({ amount: pack.amount, credits: pack.credits }); },
    async submitUtr(_u, id, utr) { calls.submitted.push([id, utr]); return (options.submit ?? "submitted") as never; },
    async recordCredit(credit) { calls.credits.push(credit); return (options.credit ?? "paid") as never; },
    async status() { return "authorized"; },
  };
  const handlers = createUpiHandlers({
    repo, getConfig: () => config, getSettings: (_e, buyer) => billingSettings({ ...env, ...options.settings }, buyer),
    getBuyer: async () => ({ gender: options.gender ?? "man", bought: options.bought === true }),
    getUserId: async () => (options.userId === undefined ? "google:owner" : options.userId), renderQr: async () => "data:image/png;base64,QR",
  });
  return { handlers, calls };
}
function post(path: string, body: unknown, headers: Record<string, string> = {}, raw?: string) {
  const origin = "https://pay.example.test";
  return new Request(`${origin}${path}`, { method: "POST", headers: { host: "pay.example.test", origin, "content-type": "application/json", ...headers }, body: raw ?? JSON.stringify(body) });
}

test("first purchase is the 5-intro starter pack: ₹200, women ₹50; later intros are ₹20 each", async () => {
  const man = fixture();
  await man.handlers.createOrder(post("/api/payments/upi/create", { credits: 1, amount: 1 }));
  assert.deepEqual(man.calls.started, [{ credits: 5, amount: 20000, fixed: true }]);
  const woman = fixture({ gender: "woman" });
  await woman.handlers.createOrder(post("/api/payments/upi/create", { credits: 9 }));
  assert.deepEqual(woman.calls.started, [{ credits: 5, amount: 5000, fixed: true }]);
  const again = fixture({ bought: true });
  await again.handlers.createOrder(post("/api/payments/upi/create", { credits: 3 }));
  assert.deepEqual(again.calls.started, [{ credits: 3, amount: 6000 }]);
});

test("choosing a pack prices it on the server and returns a QR for that exact amount", async () => {
  const { handlers, calls } = fixture({ bought: true });
  const response = await handlers.createOrder(post("/api/payments/upi/create", { credits: 5, amount: 1 }));
  assert.equal(response.status, 200);
  const data = await response.json() as Record<string, unknown>;
  assert.deepEqual(calls.started, [{ credits: 5, amount: 10000 }]);
  assert.equal(data.amount, 10000);
  assert.equal(data.vpa, "shop@okbank");
  assert.match(String(data.upi_link), /am=100\.00/);
  assert.equal(JSON.stringify(data).includes(config.secret), false);
});

test("only configured packs can be bought, and only while UPI is the active provider", async () => {
  const { handlers } = fixture({ bought: true });
  assert.equal((await handlers.createOrder(post("/p", { credits: 51 }))).status, 400);
  assert.equal((await handlers.createOrder(post("/p", { credits: 5 }, { origin: "https://evil.test" }))).status, 403);
  assert.equal((await fixture({ userId: null }).handlers.createOrder(post("/p", { credits: 5 }))).status, 401);
  assert.equal((await fixture({ settings: { PAYMENT_PROVIDER: "payu" } }).handlers.createOrder(post("/p", { credits: 5 }))).status, 403);
  assert.equal((await fixture({ settings: { DISCOVERY_PAYWALL_ENABLED: "false" } }).handlers.createOrder(post("/p", { credits: 5 }))).status, 403);
  assert.equal((await fixture({ settings: { UPI_VPA: "" } }).handlers.createOrder(post("/p", { credits: 5 }))).status, 503);
});

test("members who are awaiting confirmation never start a second payment", async () => {
  const waiting = fixture({ awaiting: order({ status: "authorized" }) });
  assert.deepEqual(await (await waiting.handlers.createOrder(post("/p", { credits: 5 }))).json(), { pending: true, order_id: "up0123456789abcdef012345" });
  assert.equal(waiting.calls.started.length, 0);
});

test("reference numbers must be exactly 12 digits, and a reused one is refused", async () => {
  const { handlers, calls } = fixture();
  for (const utr of ["12345", "abcdefghijkl", "1234567890123", ""]) assert.equal((await handlers.submit(post("/p", { order_id: "up0123456789abcdef012345", utr }))).status, 400);
  assert.equal((await handlers.submit(post("/p", { order_id: "../x", utr: "123456789012" }))).status, 404);
  assert.equal(calls.submitted.length, 0);
  const ok = await handlers.submit(post("/p", { order_id: "up0123456789abcdef012345", utr: "1234 5678 9012" }));
  assert.deepEqual(await ok.json(), { status: "awaiting_confirmation" });
  assert.deepEqual(calls.submitted, [["up0123456789abcdef012345", "123456789012"]]);
  assert.equal((await fixture({ submit: "duplicate" }).handlers.submit(post("/p", { order_id: "up0123456789abcdef012345", utr: "123456789012" }))).status, 409);
  assert.equal((await fixture({ submit: "not_found" }).handlers.submit(post("/p", { order_id: "up0123456789abcdef012345", utr: "123456789012" }))).status, 404);
  assert.deepEqual(await (await fixture({ submit: "paid" }).handlers.submit(post("/p", { order_id: "up0123456789abcdef012345", utr: "123456789012" }))).json(), { status: "paid" });
});

test("bank alerts are accepted only with the shared secret", async () => {
  const sms = JSON.stringify({ text: "Rs.80.00 credited to a/c XX1 by VPA a@b (UPI Ref No 628012345678)" });
  const { handlers, calls } = fixture();
  assert.equal((await handlers.inbound(post("/i", null, {}, sms))).status, 401);
  assert.equal((await handlers.inbound(post("/i", null, { "x-upi-secret": "wrong-secret-value" }, sms))).status, 401);
  assert.equal(calls.credits.length, 0);
  const good = await handlers.inbound(post("/i", null, { "x-upi-secret": config.secret }, sms));
  assert.deepEqual(await good.json(), { received: true, result: "paid" });
  assert.deepEqual(calls.credits, [{ amountPaise: 8000, utr: "628012345678" }]);
});

test("forwarders can send plain text, and non-credit messages are ignored without error", async () => {
  const { handlers, calls } = fixture();
  const plain = await handlers.inbound(post("/i", null, { "x-upi-secret": config.secret, "content-type": "text/plain" }, "Rs.20.00 credited to a/c XX1 UPI Ref 111122223333"));
  assert.equal(plain.status, 200);
  assert.equal(calls.credits.length, 1);
  const otp = await handlers.inbound(post("/i", { message: "Your OTP is 123456" }, { "x-upi-secret": config.secret }));
  assert.deepEqual(await otp.json(), { received: true, ignored: true });
  assert.equal(calls.credits.length, 1);
  const oversized = await handlers.inbound(post("/i", null, { "x-upi-secret": config.secret }, "x".repeat(9000)));
  assert.equal(oversized.status, 413);
});

test("only listed accounts may confirm payments by hand", () => {
  const e = { UPI_ADMIN_USER_IDS: "google:1, password:abc" };
  assert.equal(isUpiAdmin("password:abc", e), true);
  assert.equal(isUpiAdmin("google:2", e), false);
  assert.equal(isUpiAdmin(undefined, e), false);
  assert.equal(isUpiAdmin("google:1", {}), false);
});

test("each open order gets its own amount between 1 and 99 paise above the price", () => {
  assert.equal(pickAmount(8000, new Set(), () => 0), 8001);
  assert.equal(pickAmount(8000, new Set(), () => 0.9999), 8099);
  assert.equal(pickAmount(8000, new Set([8001, 8002]), () => 0), 8003);
  const almostFull = new Set(Array.from({ length: 98 }, (_, i) => 8001 + i));
  assert.equal(pickAmount(8000, almostFull, () => 0.5), 8099);
  assert.equal(pickAmount(8000, new Set([...almostFull, 8099])), null);
  const seen = new Set<number>();
  for (let i = 0; i < 99; i++) { const amount = pickAmount(8000, seen)!; assert.equal(seen.has(amount), false); seen.add(amount); }
  assert.equal(pickAmount(8000, seen), null);
});

test("the bank-alert secret can also come from the URL or the message body, but never from a wrong value", async () => {
  const sms = "Rs.80.37 credited to a/c XX1 by VPA a@b (UPI Ref No 628012345678)";
  const url = (qs: string) => new Request(`https://pay.example.test/api/payments/upi/inbound${qs}`, { method: "POST", body: sms });
  const { handlers, calls } = fixture();
  assert.equal((await handlers.inbound(url(`?key=${config.secret}`))).status, 200);
  assert.equal(calls.credits.length, 1);
  assert.equal((await handlers.inbound(url("?key=wrong-wrong-wrong-wrong"))).status, 401);
  assert.equal((await handlers.inbound(url(""))).status, 401);
  const json = (secret: string) => new Request("https://pay.example.test/api/payments/upi/inbound", { method: "POST", body: JSON.stringify({ secret, text: sms }) });
  assert.equal((await handlers.inbound(json(config.secret))).status, 200);
  assert.equal((await handlers.inbound(json("nope-nope-nope-nope"))).status, 401);
  assert.equal(calls.credits.length, 2);
});
