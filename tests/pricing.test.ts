import assert from "node:assert/strict";
import test from "node:test";
import { priceFor, parsePacks, MAX_INTROS_PER_ORDER } from "../src/lib/billing-config.ts";

const packs = parsePacks("1:2000,5:8000,10:15000");

test("any quantity is priced from the pack tiers", () => {
  assert.deepEqual(priceFor(packs, 1), { credits: 1, amount: 2000 });
  assert.deepEqual(priceFor(packs, 4), { credits: 4, amount: 8000 });   // Rs 20 each below 5
  assert.deepEqual(priceFor(packs, 5), { credits: 5, amount: 8000 });   // matches the 5 pack
  assert.deepEqual(priceFor(packs, 7), { credits: 7, amount: 11200 });  // Rs 16 each from 5
  assert.deepEqual(priceFor(packs, 10), { credits: 10, amount: 15000 });
  assert.deepEqual(priceFor(packs, 25), { credits: 25, amount: 37500 });
});

test("invalid quantities are refused", () => {
  for (const bad of [0, -1, 1.5, NaN, MAX_INTROS_PER_ORDER + 1]) assert.equal(priceFor(packs, bad), null);
  assert.equal(priceFor([], 3), null);
});
