import { getDb } from "./db.ts";
import type { Buyer } from "./billing-config.ts";

/** What decides a member's price: their profile gender, and whether they have paid before. */
export async function buyerOf(userId: string): Promise<Buyer> {
  const { rows } = await getDb().query<{ gender: string | null; bought: boolean }>(
    `SELECT (SELECT gender FROM profiles WHERE user_id = $1) AS gender,
            EXISTS (SELECT 1 FROM payment_orders WHERE user_id = $1 AND status = 'paid' AND provider <> 'admin' AND credits > 0) AS bought`, [userId]);
  return { gender: rows[0]?.gender ?? null, bought: rows[0]?.bought ?? false };
}
