import * as webpush from "web-push";
import { getDb } from "@/lib/db";

let ready: boolean | null = null;
function configure(): boolean {
  if (ready !== null) return ready;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (ready = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:support@getmysterymatch.online", pub, priv);
  return (ready = true);
}

/** Best-effort browser notification. Text is generic on purpose: no names, no numbers. Never throws. */
export async function notifyUser(userId: string, message: { title: string; body: string; url: string }): Promise<void> {
  try {
    if (!configure()) return;
    const { rows } = await getDb().query<{ endpoint: string; p256dh: string; auth: string }>("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1", [userId]);
    await Promise.all(rows.map(async (row) => {
      try {
        await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(message), { TTL: 86400 });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await getDb().query("DELETE FROM push_subscriptions WHERE endpoint = $1", [row.endpoint]);
      }
    }));
  } catch { /* notifications are optional */ }
}
