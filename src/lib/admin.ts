import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { getDb, lockProfiles, withTransaction } from "./db.ts";
import { billingSettings } from "./billing-config.ts";
import { similarityScore, isEligiblePair, type MatchingProfile } from "./matching.ts";
import type { PersonalityVector } from "./personality.ts";
import { recordRoomEventInTransaction } from "./analytics.ts";
import { QUESTIONS } from "./personality.ts";

/** Exact user ids allowed into the admin console (members, matching). Only ADMIN_USER_IDS counts. */
export function isAdmin(userId: unknown, env: Record<string, string | undefined> = process.env): boolean {
  if (typeof userId !== "string" || !userId || userId.length > 512) return false;
  return (env.ADMIN_USER_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean).includes(userId);
}

const byC = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0); // matches COLLATE "C" for ids

export type AdminStats = {
  users: number; profiles: number; started: number; active: number; suspended: number; rooms: number; openRooms: number; messages: number;
  likes: number; passes: number; openReports: number; paidOrders: number; revenuePaise: number; introsOutstanding: number; introsSpent: number;
};
export type AdminUser = {
  user_id: string; alias: string | null; age: number | null; gender: string | null; seeking: string | null; active: number | null; finished: boolean | null;
  phone: string | null; last_active: string | null; joined: string; intros_left: number; likes_given: number; rooms: number; reports_against: number;
};
export type AdminRoom = { id: string; active: number; created_at: string; a_id: string; a_alias: string; b_id: string; b_alias: string; messages: number; last_message_at: string | null };
export type Suggestion = { user_id: string; alias: string; age: number; gender: string; score: number; decision: string | null; roomed: boolean };
export type MemberOption = { user_id: string; alias: string; age: number; gender: string; active: number };
export type MemberDetail = {
  user_id: string; alias: string; age: number; gender: string; seeking: string[]; min_age: number; max_age: number; active: number; joined: string; last_active: string | null;
  answers: { prompt: string; answer: string | null }[]; likes_given: number; likes_received: number; passes_given: number;
  rooms: { id: string; other_id: string; other_alias: string; active: number; messages: number; created_at: string }[];
  intros_left: number; orders: { provider: string; status: string; amount: number; credits: number; created_at: string }[];
};
export type AdminResult = { ok: true; message: string } | { ok: false; message: string };

type ProfileRow = { user_id: string; alias: string; age: number; gender: string; seeking: string; min_age: number; max_age: number; vector: string; questionnaire_version: string; active: number };

function toMatching(row: ProfileRow): MatchingProfile {
  let vector = {} as PersonalityVector; let seeking: string[] = [];
  try { vector = JSON.parse(row.vector); seeking = JSON.parse(row.seeking); } catch { /* leave empty: scores as null */ }
  return { userId: row.user_id, active: row.active === 1, age: row.age, gender: row.gender, preferences: { acceptedGenders: seeking, minAge: row.min_age, maxAge: row.max_age }, questionnaireVersion: row.questionnaire_version, vector, blockedUserIds: [], excludedUserIds: [] };
}

export function createAdminRepo(database: () => Pool = getDb) {
  return {
    async stats(): Promise<AdminStats> {
      const n = async (sql: string) => Number((await database().query<{ n: string | null }>(sql)).rows[0]?.n ?? 0);
      const [users, profiles, started, active, rooms, openRooms, messages, likes, passes, openReports, paidOrders, revenuePaise, outstanding, spent] = await Promise.all([
        n("SELECT count(*) n FROM app_users"), n("SELECT count(*) n FROM profiles WHERE answers ~ ':[1-5]'"), n("SELECT count(*) n FROM profiles WHERE answers !~ ':[1-5]'"), n("SELECT count(*) n FROM profiles WHERE active = 1 AND answers ~ ':[1-5]'"),
        n("SELECT count(*) n FROM rooms"), n("SELECT count(*) n FROM rooms WHERE active = 1"), n("SELECT count(*) n FROM messages"),
        n("SELECT count(*) n FROM decisions WHERE decision = 'like'"), n("SELECT count(*) n FROM decisions WHERE decision = 'pass'"),
        n("SELECT count(*) n FROM safety_reports WHERE status = 'open'"),
        n("SELECT count(*) n FROM payment_orders WHERE status = 'paid' AND provider <> 'admin'"),
        n("SELECT coalesce(sum(amount - amount_refunded), 0) n FROM payment_orders WHERE status = 'paid' AND provider <> 'admin'"),
        n("SELECT coalesce(sum(credits), 0) n FROM payment_orders WHERE status = 'paid'"), n("SELECT count(*) n FROM paid_introductions"),
      ]);
      return { users, profiles, started, active, suspended: await n("SELECT count(*) n FROM profiles WHERE active = 0"), rooms, openRooms, messages, likes, passes, openReports, paidOrders, revenuePaise, introsOutstanding: Math.max(0, outstanding - spent), introsSpent: spent };
    },

    async listUsers(search: string, limit = 100): Promise<AdminUser[]> {
      const q = `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`;
      return (await database().query<AdminUser>(`
        SELECT u.user_id, p.alias, p.age, p.gender, p.seeking, p.active, (p.answers ~ ':[1-5]') AS finished, u.created_at::text AS joined, u.phone,
          GREATEST(p.last_seen_at, (SELECT max(m.created_at::timestamptz) FROM messages m WHERE m.sender_id = u.user_id))::text AS last_active,
          GREATEST(0, coalesce((SELECT sum(o.credits) FROM payment_orders o WHERE o.user_id = u.user_id AND o.status = 'paid'), 0)
            - (SELECT count(*) FROM paid_introductions i WHERE i.viewer_id = u.user_id))::int AS intros_left,
          (SELECT count(*) FROM decisions d WHERE d.actor_id = u.user_id AND d.decision = 'like')::int AS likes_given,
          (SELECT count(*) FROM rooms r WHERE r.user_a = u.user_id OR r.user_b = u.user_id)::int AS rooms,
          (SELECT count(*) FROM safety_reports s WHERE s.reported_id = u.user_id)::int AS reports_against
        FROM app_users u LEFT JOIN profiles p ON p.user_id = u.user_id
        WHERE $1 = '%%' OR p.alias ILIKE $1 OR u.user_id ILIKE $1 OR u.phone ILIKE $1
        ORDER BY u.created_at DESC LIMIT $2`, [q, limit])).rows;
    },

    /** Everyone with a profile, for pick-lists. */
    async listMembers(limit = 500): Promise<MemberOption[]> {
      return (await database().query<MemberOption>("SELECT user_id, alias, age, gender, active FROM profiles ORDER BY alias COLLATE \"C\" LIMIT $1", [limit])).rows;
    },

    /** One member's profile, answers in plain words, activity and payments. Never message text. */
    async memberDetail(userId: string): Promise<MemberDetail | null> {
      const db = database();
      const p = (await db.query<{ user_id: string; alias: string; age: number; gender: string; seeking: string; min_age: number; max_age: number; active: number; answers: string; joined: string; last_active: string | null }>(
        "SELECT p.user_id, p.alias, p.age, p.gender, p.seeking, p.min_age, p.max_age, p.active, p.answers, u.created_at::text AS joined, GREATEST(p.last_seen_at, (SELECT max(m.created_at::timestamptz) FROM messages m WHERE m.sender_id = p.user_id))::text AS last_active FROM profiles p JOIN app_users u USING (user_id) WHERE p.user_id = $1", [userId])).rows[0];
      if (!p) return null;
      let raw: Record<string, number | null> = {}; let seeking: string[] = [];
      try { raw = JSON.parse(p.answers); seeking = JSON.parse(p.seeking); } catch { /* show what we can */ }
      const answers = QUESTIONS.map((q) => { const v = raw[q.id]; return { prompt: q.prompt, answer: typeof v === "number" ? q.anchors[v - 1] ?? null : null }; });
      const [dec, rooms, orders, left] = await Promise.all([
        db.query<{ given: string; passes: string; received: string }>("SELECT (SELECT count(*) FROM decisions WHERE actor_id=$1 AND decision='like') given, (SELECT count(*) FROM decisions WHERE actor_id=$1 AND decision='pass') passes, (SELECT count(*) FROM decisions WHERE target_id=$1 AND decision='like') received", [userId]),
        db.query<MemberDetail["rooms"][number]>("SELECT r.id, o.user_id AS other_id, o.alias AS other_alias, r.active, r.created_at, (SELECT count(*) FROM messages m WHERE m.room_id=r.id)::int AS messages FROM rooms r JOIN profiles o ON o.user_id = CASE WHEN r.user_a=$1 THEN r.user_b ELSE r.user_a END WHERE r.user_a=$1 OR r.user_b=$1 ORDER BY r.created_at DESC", [userId]),
        db.query<MemberDetail["orders"][number]>("SELECT provider, status, amount, credits, created_at::text AS created_at FROM payment_orders WHERE user_id=$1 ORDER BY created_at DESC", [userId]),
        db.query<{ n: number }>("SELECT GREATEST(0, coalesce((SELECT sum(credits) FROM payment_orders WHERE user_id=$1 AND status='paid'),0) - (SELECT count(*) FROM paid_introductions WHERE viewer_id=$1))::int AS n", [userId]),
      ]);
      return { user_id: p.user_id, alias: p.alias, age: p.age, gender: p.gender, seeking, min_age: p.min_age, max_age: p.max_age, active: p.active, joined: p.joined, last_active: p.last_active, answers,
        likes_given: Number(dec.rows[0].given), likes_received: Number(dec.rows[0].received), passes_given: Number(dec.rows[0].passes), rooms: rooms.rows, intros_left: left.rows[0].n, orders: orders.rows };
    },

    async setActive(userId: string, active: boolean): Promise<AdminResult> {
      return withTransaction(database(), async (client) => {
        await lockProfiles(client, [userId]);
        const r = await client.query("UPDATE profiles SET active = $2, updated_at = $3 WHERE user_id = $1", [userId, active ? 1 : 0, new Date().toISOString()]);
        if (!r.rowCount) return { ok: false, message: "That member has no profile yet." } as const;
        if (!active) await client.query("DELETE FROM candidate_tokens WHERE viewer_id = $1 OR target_id = $1", [userId]);
        return { ok: true, message: active ? "Member reactivated." : "Member suspended: hidden from matching and chats." } as const;
      });
    },

    /** Give a member free introductions. Recorded as an 'admin' order, never as revenue. */
    async grantIntros(userId: string, credits: number, env: Record<string, string | undefined> = process.env): Promise<AdminResult> {
      if (!Number.isInteger(credits) || credits < 1 || credits > 20) return { ok: false, message: "Grant between 1 and 20 introductions." };
      const mode = billingSettings(env).mode;
      const id = randomUUID().replaceAll("-", "");
      return withTransaction(database(), async (client) => {
        if (!(await client.query("SELECT 1 FROM app_users WHERE user_id = $1 FOR UPDATE", [userId])).rowCount) return { ok: false, message: "Unknown member." } as const;
        await client.query(
          "INSERT INTO payment_orders (order_id, user_id, receipt, key_id, mode, amount, currency, status, provider, credits, payment_id) VALUES ($1,$2,$3,'admin',$4,0,'INR','paid','admin',$5,$6)",
          [`admin_${id}`, userId, `mm_admin_${id}`, mode, credits, `admin_grant_${id}`]);
        return { ok: true, message: `Granted ${credits} introduction${credits > 1 ? "s" : ""}.` } as const;
      });
    },

    /** Forget a member's "pass" choices so they can be shown people again. */
    async resetPasses(userId: string): Promise<AdminResult> {
      const r = await database().query("DELETE FROM decisions WHERE actor_id = $1 AND decision = 'pass'", [userId]);
      return { ok: true, message: `Cleared ${r.rowCount ?? 0} pass${r.rowCount === 1 ? "" : "es"}.` };
    },

    async listRooms(limit = 60): Promise<AdminRoom[]> {
      return (await database().query<AdminRoom>(`
        SELECT r.id, r.active, r.created_at, r.user_a AS a_id, pa.alias AS a_alias, r.user_b AS b_id, pb.alias AS b_alias,
          (SELECT count(*) FROM messages m WHERE m.room_id = r.id)::int AS messages,
          (SELECT max(m.created_at) FROM messages m WHERE m.room_id = r.id) AS last_message_at
        FROM rooms r JOIN profiles pa ON pa.user_id = r.user_a JOIN profiles pb ON pb.user_id = r.user_b
        ORDER BY r.created_at DESC LIMIT $1`, [limit])).rows;
    },

    async setRoomActive(roomId: string, active: boolean): Promise<AdminResult> {
      const r = await database().query("UPDATE rooms SET active = $2 WHERE id = $1", [roomId, active ? 1 : 0]);
      return r.rowCount ? { ok: true, message: active ? "Chat reopened." : "Chat closed." } : { ok: false, message: "Room not found." };
    },

    /** Introduce two members directly: records mutual likes and opens their chat. */
    async forceMatch(aId: string, bId: string): Promise<AdminResult> {
      const a = aId.trim(); const b = bId.trim();
      if (!a || !b || a === b) return { ok: false, message: "Pick two different members." };
      return withTransaction(database(), async (client) => {
        await lockProfiles(client, [a, b]);
        const rows = (await client.query<ProfileRow>("SELECT * FROM profiles WHERE user_id = ANY($1::text[])", [[a, b]])).rows;
        if (rows.length !== 2) return { ok: false, message: "Both members need a profile." } as const;
        if (rows.some((row) => row.active !== 1)) return { ok: false, message: "One of them is suspended." } as const;
        if ((await client.query("SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)", [a, b])).rowCount) return { ok: false, message: "One has blocked the other." } as const;
        const [first, second] = [a, b].sort(byC);
        for (const [actor, target] of [[a, b], [b, a]]) {
          await client.query("INSERT INTO decisions (actor_id, target_id, decision) VALUES ($1,$2,'like') ON CONFLICT (actor_id, target_id) DO UPDATE SET decision = 'like'", [actor, target]);
        }
        const existing = await client.query<{ id: string; active: number }>("SELECT id, active FROM rooms WHERE user_a = $1 AND user_b = $2", [first, second]);
        if (existing.rows[0]) {
          await client.query("UPDATE rooms SET active = 1 WHERE id = $1", [existing.rows[0].id]);
          return { ok: true, message: existing.rows[0].active === 1 ? "They were already matched." : "Their chat is open again." } as const;
        }
        const roomId = randomUUID();
        await client.query("INSERT INTO rooms (id, user_a, user_b) VALUES ($1,$2,$3)", [roomId, first, second]);
        await recordRoomEventInTransaction(client, first, roomId, "match_created");
        await recordRoomEventInTransaction(client, second, roomId, "match_created");
        return { ok: true, message: "Matched. Their chat is open." } as const;
      });
    },

    /** Best matches for one member by the same score and eligibility rules the app uses. */
    async suggestions(userId: string, limit = 12): Promise<{ me: { alias: string } | null; list: Suggestion[] }> {
      const db = database();
      const rows = (await db.query<ProfileRow>("SELECT * FROM profiles WHERE active = 1 OR user_id = $1", [userId])).rows;
      const me = rows.find((row) => row.user_id === userId);
      if (!me) return { me: null, list: [] };
      const mine = toMatching(me);
      const [dec, roomsQ, blocksQ] = await Promise.all([
        db.query<{ target_id: string; decision: string }>("SELECT target_id, decision FROM decisions WHERE actor_id = $1", [userId]),
        db.query<{ other: string }>("SELECT CASE WHEN user_a = $1 THEN user_b ELSE user_a END AS other FROM rooms WHERE user_a = $1 OR user_b = $1", [userId]),
        db.query<{ other: string }>("SELECT CASE WHEN blocker_id = $1 THEN blocked_id ELSE blocker_id END AS other FROM blocks WHERE blocker_id = $1 OR blocked_id = $1", [userId]),
      ]);
      const decisions = new Map(dec.rows.map((d) => [d.target_id, d.decision]));
      const roomed = new Set(roomsQ.rows.map((r) => r.other)); const blocked = new Set(blocksQ.rows.map((r) => r.other));
      const list: Suggestion[] = [];
      for (const row of rows) {
        if (row.user_id === userId || blocked.has(row.user_id) || row.active !== 1) continue;
        const theirs = toMatching(row);
        if (!isEligiblePair(mine, theirs, { allowWithoutAnswers: true })) continue;
        const score = similarityScore(mine, theirs) ?? -1; // -1 = matched on preferences only
        list.push({ user_id: row.user_id, alias: row.alias, age: row.age, gender: row.gender, score, decision: decisions.get(row.user_id) ?? null, roomed: roomed.has(row.user_id) });
      }
      list.sort((x, y) => y.score - x.score);
      return { me: { alias: me.alias }, list: list.slice(0, limit) };
    },
  };
}
