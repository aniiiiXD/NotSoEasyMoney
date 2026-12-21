import assert from "node:assert/strict";
import test from "node:test";
import { QUESTION_IDS } from "../src/lib/personality.ts";
import { interviewStep, parseAnswersJson, parseTurns, MAX_TURNS } from "../src/lib/interview.ts";
import { createHydeChat } from "../src/lib/hyde.ts";

const allAnswers = (v: number | null) => JSON.stringify(Object.fromEntries(QUESTION_IDS.map((id) => [id, v])));
const turns = (n: number) => Array.from({ length: n }, (_, i) => [{ role: "assistant" as const, content: "q" }, { role: "user" as const, content: `a${i}` }]).flat();

test("parseTurns rejects bad history", () => {
  assert.throws(() => parseTurns("x"));
  assert.throws(() => parseTurns([{ role: "system", content: "hi" }]));
  assert.throws(() => parseTurns([{ role: "assistant", content: "hi" }]));
  assert.throws(() => parseTurns([{ role: "user", content: "x".repeat(601) }]));
  assert.deepEqual(parseTurns([{ role: "user", content: " hi\u0000 " }]), [{ role: "user", content: "hi" }]);
});

test("parseAnswersJson tolerates fences and bad values", () => {
  const ok = parseAnswersJson("```json\n" + allAnswers(4) + "\n```");
  assert.equal(ok?.life_of_party, 4);
  const mixed = parseAnswersJson(JSON.stringify({ life_of_party: 9, like_order: "5", relaxed: 2 }));
  assert.equal(mixed?.life_of_party, null); assert.equal(mixed?.like_order, 5); assert.equal(mixed?.relaxed, 2);
  assert.equal(parseAnswersJson("no json"), null);
});

test("early turns keep asking and never leak the READY token", async () => {
  const r = await interviewStep(turns(2), async () => "Nice! What about parties? [[READY]]");
  assert.equal(r.done, false);
  assert.ok(!r.reply.includes("[[READY]]"));
});

test("finishes with validated answers when the model is ready", async () => {
  let call = 0;
  const r = await interviewStep(turns(6), async () => (++call === 1 ? "Great, thanks. [[READY]]" : allAnswers(3)));
  assert.equal(r.done, true);
  if (r.done) assert.equal(r.answers.sailboat, 3);
});

test("a thin extraction asks for more, until the turn cap", async () => {
  const thin = async (_m: unknown, o?: { temperature?: number }) => (o?.temperature === 0 ? allAnswers(null) : "More? [[READY]]");
  assert.equal((await interviewStep(turns(6), thin)).done, false);
  const capped = await interviewStep(turns(MAX_TURNS), thin);
  assert.equal(capped.done, true);
});

test("hyde client sends the key as a bearer token and parses content", async () => {
  let seen: { url: string; auth: string | null } = { url: "", auth: null };
  const fake = (async (url: string, init: RequestInit) => {
    seen = { url, auth: new Headers(init.headers).get("authorization") };
    return new Response(JSON.stringify({ choices: [{ message: { content: " hi " } }] }));
  }) as unknown as typeof fetch;
  const chat = createHydeChat({ HYDE_INFERENCE_API_KEY: "k" }, fake);
  assert.equal(await chat([{ role: "user", content: "x" }]), "hi");
  assert.equal(seen.auth, "Bearer k"); assert.ok(seen.url.endsWith("/chat/completions"));
  await assert.rejects(createHydeChat({}, fake)([{ role: "user", content: "x" }]));
});
