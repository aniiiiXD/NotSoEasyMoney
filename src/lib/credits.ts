import type { Pool } from "pg";
import { getDb } from "./db.ts";
import type { PaymentMode } from "./billing-config.ts";

/** Paid introductions a member has not used yet. */
export async function creditsLeft(userId: string, mode: PaymentMode, database: () => Pool = getDb): Promise<number> {
  const row = (await database().query<{ left: number }>(
    "SELECT GREATEST(0, coalesce((SELECT sum(credits) FROM payment_orders WHERE user_id = $1 AND mode = $2 AND status = 'paid'), 0) - (SELECT count(*) FROM paid_introductions WHERE viewer_id = $1 AND mode = $2))::int AS left",
    [userId, mode])).rows[0];
  return row?.left ?? 0;
}
