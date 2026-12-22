import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { isSameOrigin, readJsonWithLimit } from "@/lib/request";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const userId = (await auth())?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to continue." }, { status: 401 });
  if (!isSameOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403 });
  try {
    const body = (await readJsonWithLimit(request, 4096)) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
    const endpoint = body?.endpoint, p256dh = body?.keys?.p256dh, authKey = body?.keys?.auth;
    if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || endpoint.length > 1024 || typeof p256dh !== "string" || typeof authKey !== "string") {
      return Response.json({ error: "Invalid subscription." }, { status: 400 });
    }
    await getDb().query(`INSERT INTO push_subscriptions(endpoint, user_id, p256dh, auth) VALUES ($1, $2, $3, $4)
      ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`, [endpoint, userId, p256dh, authKey]);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Could not save." }, { status: 400 });
  }
}
