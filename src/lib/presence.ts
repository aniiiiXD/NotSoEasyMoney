import { getDb } from "./db";

/** Admins call a member "online" if seen within this window. */
export const ONLINE_WINDOW_MS = 2 * 60 * 1000;

/** Best effort, at most once a minute per member. Never blocks or fails a request. */
export function touchLastSeen(userId: string): void {
  void getDb()
    .query("UPDATE profiles SET last_seen_at = now() WHERE user_id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '1 minute')", [userId])
    .catch(() => {});
}

export function isOnline(lastActive: string | null): boolean {
  return lastActive !== null && Date.now() - new Date(lastActive).getTime() < ONLINE_WINDOW_MS;
}

/** "just now", "12m ago", "3h ago", "2d ago". */
export function agoLabel(lastActive: string | null): string | null {
  if (!lastActive) return null;
  const minutes = Math.max(0, Math.round((Date.now() - new Date(lastActive).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}
