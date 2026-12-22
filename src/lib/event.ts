import { getDb } from "@/lib/db";

/**
 * Mood Indigo mode: while it is on, a mutual match shows each person the other's WhatsApp number
 * instead of opening a chat. It switches itself off after MOOD_INDIGO_UNTIL (default: end of 25 Dec 2026, IST).
 * MOOD_INDIGO_MODE=off turns it off right away.
 */
export function moodIndigoActive(now = new Date()): boolean {
  if (process.env.MOOD_INDIGO_MODE === "off") return false;
  const until = Date.parse(process.env.MOOD_INDIGO_UNTIL || "2026-12-25T23:59:59+05:30");
  return Number.isFinite(until) && now.getTime() <= until;
}

export type EventState = { attending: boolean | null; hasPhone: boolean };

export async function eventState(userId: string): Promise<EventState> {
  const row = (await getDb().query<{ mood_indigo: number | null; phone: string | null }>("SELECT mood_indigo, phone FROM app_users WHERE user_id = $1", [userId])).rows[0];
  return { attending: row?.mood_indigo == null ? null : row.mood_indigo === 1, hasPhone: !!row?.phone };
}

export type MatchContact = { alias: string; theirPhone: string | null; myPhone: string | null; bothAttending: boolean };

/** The other person's number, only for someone in an open mutual room with them. WhatsApp is for matches where both are going to Mood Indigo. */
export async function matchContact(userId: string, roomId: string): Promise<MatchContact | null> {
  const row = (await getDb().query<{ alias: string; their_phone: string | null; my_phone: string | null; both: boolean }>(`
    SELECT other.alias, ou.phone AS their_phone, mu.phone AS my_phone, (ou.mood_indigo = 1 AND mu.mood_indigo = 1) AS both
    FROM rooms r
    JOIN profiles other ON other.user_id = CASE WHEN r.user_a = $1 THEN r.user_b ELSE r.user_a END
    JOIN app_users ou ON ou.user_id = other.user_id
    LEFT JOIN app_users mu ON mu.user_id = $1
    WHERE r.id = $2 AND r.active = 1 AND r.closed_at IS NULL AND (r.user_a = $1 OR r.user_b = $1)
      AND substr(r.user_a, 1, 5) <> 'demo:' AND substr(r.user_a, 1, 7) <> 'sample:'
      AND substr(r.user_b, 1, 5) <> 'demo:' AND substr(r.user_b, 1, 7) <> 'sample:'`, [userId, roomId])).rows[0];
  return row ? { alias: row.alias, theirPhone: row.their_phone, myPhone: row.my_phone, bothAttending: row.both === true } : null;
}
