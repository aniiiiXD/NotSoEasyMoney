import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { getDb } from "@/lib/db";
import { getOwnProfile, listCandidates } from "@/lib/local-matching";
import { hasAnswers } from "@/lib/personality";
import Discovery from "./discovery";
import { discoveryAccess } from "@/lib/discovery-access";
import { formatPaymentAmount, PRIORITY_MIN_INTROS } from "@/lib/billing-config";
import { isAdmin } from "@/lib/admin";
import { introStatus } from "@/lib/credits";
import { matchWithoutAnswers } from "@/lib/quiz-config";

export default async function DiscoverPage() {
  const userId = (await auth())?.user?.id;
  if (!userId) redirect("/sign-in");
  const db = getDb();
  const profile = await getOwnProfile(db, userId);
  if (!profile) redirect("/join");
  if (profile.seeking.length === 0) redirect("/join");
  const answered = hasAnswers(profile.answers);
  if (!answered && !matchWithoutAnswers()) redirect("/join?edit=1");
  // Best effort, at most every 10 minutes: lets recently active members rank slightly higher.
  void db.query("UPDATE profiles SET last_seen_at = now() WHERE user_id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '10 minutes')", [userId]).catch(() => {});
  const billing = await discoveryAccess(userId);
  const status = billing.enabled ? await introStatus(userId, billing.mode) : null;
  const introsLeft = status?.left ?? 0;
  const candidates = await listCandidates(db, userId, billing.enabled ? { mode: billing.mode } : undefined) ?? [];
  async function logout() { "use server"; await signOut({ redirectTo: "/" }); }
  return <Discovery alias={profile.alias} initial={candidates} logout={logout} isAdmin={isAdmin(userId)} introsLeft={introsLeft} answered={answered} status={status} billing={{ enabled: billing.enabled, credit: billing.allowed, price: formatPaymentAmount(billing.amount), tiers: billing.packs.map((pack) => ({ credits: pack.credits, each: formatPaymentAmount(Math.round(pack.amount / pack.credits)) })), priorityMin: PRIORITY_MIN_INTROS }} />;
}
