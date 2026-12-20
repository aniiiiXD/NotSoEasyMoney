import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { withTransaction } from "./db.ts";
import { hashPassword, normalizeEmail, passwordProblem, verifyPassword } from "./password.ts";
import { normalizeReferralCode } from "./referrals.ts";

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
// Hash of an unused password, checked when an email is unknown so lookups take the same time.
const DUMMY_HASH = hashPassword("not-a-real-password-for-timing");

export type AccountInputProblem = "email" | "password" | "exists";
export class AccountInputError extends Error {
  constructor(readonly problem: AccountInputProblem) { super(problem); }
}

/** Create an account with its first sign-in. Returns the new user ID. */
export async function createPasswordAccount(db: Pool, emailInput: unknown, password: unknown, referralCode: string | null): Promise<string> {
  const email = normalizeEmail(emailInput);
  if (!email) throw new AccountInputError("email");
  const problem = passwordProblem(password, email);
  if (problem) throw new AccountInputError("password");
  const hash = await hashPassword(password as string);
  const userId = `password:${randomUUID()}`;
  return withTransaction(db, async (client) => {
    const taken = await client.query("SELECT 1 FROM password_accounts WHERE email = $1", [email]);
    if (taken.rowCount) throw new AccountInputError("exists");
    await client.query("INSERT INTO app_users (user_id) VALUES ($1)", [userId]);
    await client.query("INSERT INTO password_accounts (user_id, email, password_hash) VALUES ($1, $2, $3)", [userId, email, hash]);
    if (referralCode && normalizeReferralCode(referralCode) === referralCode) {
      await client.query(`INSERT INTO referral_attributions (user_id, code)
        SELECT $1, code FROM referral_codes WHERE code = $2 AND active = true`, [userId, referralCode]);
    }
    return userId;
  }).catch((error: unknown) => {
    // A concurrent signup with the same email loses on the unique index.
    if ((error as { code?: string })?.code === "23505") throw new AccountInputError("exists");
    throw error;
  });
}

/** Check credentials. Five wrong passwords lock the account for 15 minutes. */
export async function authenticatePassword(db: Pool, emailInput: unknown, password: unknown): Promise<string | null> {
  const email = normalizeEmail(emailInput);
  if (!email || typeof password !== "string" || password.length === 0 || password.length > 128) return null;
  const { rows } = await db.query<{ user_id: string; password_hash: string; locked: boolean }>(
    "SELECT user_id, password_hash, (locked_until IS NOT NULL AND locked_until > now()) AS locked FROM password_accounts WHERE email = $1",
    [email],
  );
  const account = rows[0];
  if (!account) {
    await verifyPassword(password, await DUMMY_HASH);
    return null;
  }
  if (account.locked) {
    await verifyPassword(password, await DUMMY_HASH);
    return null;
  }
  if (await verifyPassword(password, account.password_hash)) {
    await db.query("UPDATE password_accounts SET failed_attempts = 0, locked_until = NULL WHERE user_id = $1 AND (failed_attempts <> 0 OR locked_until IS NOT NULL)", [account.user_id]);
    return account.user_id;
  }
  await db.query(
    `UPDATE password_accounts SET
       failed_attempts = CASE WHEN failed_attempts + 1 >= $2 THEN 0 ELSE failed_attempts + 1 END,
       locked_until = CASE WHEN failed_attempts + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END
     WHERE user_id = $1`,
    [account.user_id, MAX_FAILED_ATTEMPTS, LOCK_MINUTES],
  );
  return null;
}
