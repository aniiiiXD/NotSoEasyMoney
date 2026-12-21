import assert from "node:assert/strict";
import test from "node:test";
import { isAdmin } from "../src/lib/admin.ts";

test("isAdmin matches exact ids from ADMIN_USER_IDS only", () => {
  const env = { ADMIN_USER_IDS: "google:1, password:2", UPI_ADMIN_USER_IDS: "google:3" };
  assert.equal(isAdmin("google:1", env), true);
  assert.equal(isAdmin("password:2", env), true);
  assert.equal(isAdmin("google:3", env), false); // older per-dashboard lists do not open the console
  assert.equal(isAdmin("google:11", env), false);
  assert.equal(isAdmin("", env), false);
  assert.equal(isAdmin(undefined, env), false);
  assert.equal(isAdmin("google:1", {}), false);
});
