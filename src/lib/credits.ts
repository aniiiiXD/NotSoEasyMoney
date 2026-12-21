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

export type IntroItem = { alias: string | null; revealedAt: string; state: "chat" | "waiting" | "passed" | "undecided" };
export type IntroStatus = { paidBought: number; bought: number; used: number; left: number; items: IntroItem[]; openChats: number; waitingReplies: number };

/** Everything a member needs to see about their introductions: bought, used, left, and how each one went. */
export async function introStatus(userId: string, mode: PaymentMode, database: () => Pool = getDb): Promise<IntroStatus> {
  const db = database();
  const [totals, items] = await Promise.all([
    db.query<{ bought: number; used: number; paid_bought: number }>(
      "SELECT coalesce((SELECT sum(credits) FROM payment_orders WHERE user_id = $1 AND mode = $2 AND status = 'paid' AND provider <> 'admin'), 0)::int AS paid_bought, coalesce((SELECT sum(credits) FROM payment_orders WHERE user_id = $1 AND mode = $2 AND status = 'paid'), 0)::int AS bought, (SELECT count(*) FROM paid_introductions WHERE viewer_id = $1 AND mode = $2)::int AS used",
      [userId, mode]),
    db.query<{ alias: string | null; revealed_at: string; decision: string | null; room_active: number | null }>(
      `SELECT p.alias, i.revealed_at::text AS revealed_at, d.decision,
              (SELECT r.active FROM rooms r WHERE (r.user_a = i.viewer_id AND r.user_b = i.target_id) OR (r.user_b = i.viewer_id AND r.user_a = i.target_id) LIMIT 1) AS room_active
       FROM paid_introductions i
       LEFT JOIN profiles p ON p.user_id = i.target_id
       LEFT JOIN decisions d ON d.actor_id = i.viewer_id AND d.target_id = i.target_id
       WHERE i.viewer_id = $1 AND i.mode = $2 ORDER BY i.revealed_at DESC LIMIT 20`, [userId, mode]),
  ]);
  const list: IntroItem[] = items.rows.map((row) => ({
    alias: row.alias, revealedAt: row.revealed_at,
    state: row.room_active !== null ? "chat" : row.decision === "like" ? "waiting" : row.decision === "pass" ? "passed" : "undecided",
  }));
  const { bought, used, paid_bought: paidBought } = totals.rows[0];
  return { paidBought, bought, used, left: Math.max(0, bought - used), items: list, openChats: list.filter((i) => i.state === "chat").length, waitingReplies: list.filter((i) => i.state === "waiting").length };
}
