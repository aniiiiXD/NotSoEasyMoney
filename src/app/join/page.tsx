import { moodIndigoActive } from "@/lib/event";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { getDb } from "@/lib/db";
import { getOwnProfile } from "@/lib/local-matching";
import { hasEnoughAnswers } from "@/lib/personality";
import ProfileForm from "./profile-form";
import { discoveryAccess } from "@/lib/discovery-access";
import { formatPaymentAmount } from "@/lib/billing-config";
import { hydeEnabled } from "@/lib/hyde";
import { matchWithoutAnswers, quizQuestionIds } from "@/lib/quiz-config";

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const userId = (await auth())?.user?.id;
  if (!userId) redirect("/sign-in");
  const profile = await getOwnProfile(getDb(), userId);
  const account = (await getDb().query<{ phone: string | null; mood_indigo: number | null }>("SELECT phone, mood_indigo FROM app_users WHERE user_id = $1", [userId])).rows[0];
  const phone = account?.phone ?? "";
  const initialMood = account?.mood_indigo == null ? "" : account.mood_indigo === 1 ? "yes" : "no";
  const { edit } = await searchParams;
  if (profile && hasEnoughAnswers(profile.answers) && edit !== "1") redirect("/discover");
  async function logout() { "use server"; await signOut({ redirectTo: "/" }); }
  const access = await discoveryAccess(userId);
  return <ProfileForm initial={profile} initialPhone={phone} initialMood={initialMood} eventOn={moodIndigoActive()} logout={logout} paymentRequired={!access.allowed} price={formatPaymentAmount(access.amount)} testMode={access.mode === "test"} aiEnabled={hydeEnabled()} questionIds={[...quizQuestionIds()]} canSkip={matchWithoutAnswers()} />;
}
