import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, normalizeEmail, passwordProblem, verifyPassword } from "../src/lib/password.ts";
import { isManagedUserId } from "../src/lib/user-id.ts";
import { createAuthCallbacks, passwordSignInAvailable } from "../src/lib/auth-config.ts";
import { signInErrorMessage } from "../src/app/sign-in/auth-error.ts";

test("passwords hash with a unique salt and verify only the right password", async () => {
  const first = await hashPassword("correct horse battery");
  const second = await hashPassword("correct horse battery");
  assert.notEqual(first, second);
  assert.match(first, /^scrypt\$16384\$8\$1\$/);
  assert.equal(first.includes("correct horse"), false);
  assert.equal(await verifyPassword("correct horse battery", first), true);
  assert.equal(await verifyPassword("correct horse batterY", first), false);
  assert.equal(await verifyPassword("", first), false);
});

test("malformed stored hashes never verify", async () => {
  for (const stored of ["", "plain", "scrypt$1$2$3", "bcrypt$16384$8$1$AAAA$AAAA", "scrypt$x$y$z$AAAA$AAAA"]) {
    assert.equal(await verifyPassword("anything", stored), false);
  }
});

test("emails are trimmed, lower-cased and validated", () => {
  assert.equal(normalizeEmail("  Person@Example.COM "), "person@example.com");
  for (const bad of ["", "no-at-sign", "a@b", "a b@c.d", 42, null, undefined, `${"a".repeat(250)}@x.io`]) {
    assert.equal(normalizeEmail(bad), null);
  }
});

test("password rules", () => {
  assert.equal(passwordProblem("a-decent-passphrase"), null);
  assert.ok(passwordProblem("short"));
  assert.ok(passwordProblem("x".repeat(129)));
  assert.ok(passwordProblem("aaaaaaaaaaaa"));
  assert.ok(passwordProblem("person@example.com", "person@example.com"));
  assert.ok(passwordProblem(undefined));
});

test("both account kinds count as managed users", () => {
  assert.equal(isManagedUserId("google:123"), true);
  assert.equal(isManagedUserId("password:0b3f-uuid"), true);
  for (const id of ["google:", "password:", "demo:1", "local:abc", "123"]) assert.equal(isManagedUserId(id), false);
});

test("password sign-in needs storage and a signing secret", () => {
  assert.equal(passwordSignInAvailable({ DATABASE_URL: "postgres://x", AUTH_SECRET: "s" }), true);
  assert.equal(passwordSignInAvailable({ DATABASE_URL: "postgres://x" }), false);
  assert.equal(passwordSignInAvailable({ AUTH_SECRET: "s" }), false);
});

function callbacks(version: string | null = "v1") {
  return createAuthCallbacks({
    readPendingReferral: async () => null,
    registerGoogleAccount: async () => true,
    accountVersion: async () => version,
  });
}

test("a password session carries the user ID and account version, and nothing personal", async () => {
  const token = await callbacks().jwt!({
    token: { email: "person@example.com", name: "N", sub: "x" },
    user: { id: "password:abc" },
    account: { provider: "credentials", providerAccountId: "abc", type: "credentials" },
  } as never);
  assert.deepEqual(token, { userId: "password:abc", accountVersion: "v1" });
});

test("a password session for a deleted account is refused, as is an unknown ID kind", async () => {
  const gone = await callbacks(null).jwt!({
    token: {}, user: { id: "password:abc" },
    account: { provider: "credentials", providerAccountId: "abc", type: "credentials" },
  } as never);
  assert.equal(gone, null);
  const odd = await callbacks().jwt!({ token: { userId: "stranger:1" }, user: undefined } as never);
  assert.equal(odd, null);
});

test("later requests require the stored account version to match", async () => {
  assert.deepEqual(await callbacks("v1").jwt!({ token: { userId: "password:abc", accountVersion: "v1" } } as never), { userId: "password:abc", accountVersion: "v1" });
  assert.equal(await callbacks("v2").jwt!({ token: { userId: "password:abc", accountVersion: "v1" } } as never), null);
});

test("sign-up errors use fixed messages", () => {
  assert.match(signInErrorMessage("SignupExists")!, /already exists/);
  assert.match(signInErrorMessage("SignupPassword")!, /10–128/);
  assert.match(signInErrorMessage("SignupEmail")!, /valid email/);
  assert.match(signInErrorMessage("SignupAge")!, /18/);
});
