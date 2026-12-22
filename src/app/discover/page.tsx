import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { getDb } from "@/lib/db";
import { touchLastSeen } from "@/lib/presence";
import { getOwnProfile, listCandidates } from "@/lib/local-matching";
import { hasAnswers } from "@/lib/personality";
import Discovery from "./discovery";
import EventCard from "./event-card";
import PushPrompt from "./push-prompt";
import { listRooms } from "@/lib/chat";
import { eventState, moodIndigoActive } from "@/lib/event";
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
  // Lets recently active members rank slightly higher, and shows admins who is online.
  touchLastSeen(userId);
  const billing = await discoveryAccess(userId);
  const status = billing.enabled ? await introStatus(userId, billing.mode) : null;
  const introsLeft = status?.left ?? 0;
  const candidates = await listCandidates(db, userId, billing.enabled ? { mode: billing.mode } : undefined) ?? [];
  async function logout() { "use server"; await signOut({ redirectTo: "/" }); }
  const eventOn = moodIndigoActive();
  const event = eventOn ? await eventState(userId) : null;
  const whatsapp = eventOn && event?.attending === true;
  const banner = <>{event && <EventCard state={event} />}<PushPrompt /></>;
  const matches = whatsapp ? (await listRooms(userId)).filter((room) => !room.closed).map((room) => ({ id: room.id, alias: room.alias })) : [];
  return <Discovery whatsapp={whatsapp} banner={banner} matches={matches} alias={profile.alias} initial={candidates} logout={logout} isAdmin={isAdmin(userId)} introsLeft={introsLeft} answered={answered} status={status} billing={{ enabled: billing.enabled, credit: billing.allowed, price: formatPaymentAmount(billing.perIntro), tiers: billing.packs.map((pack) => ({ credits: pack.credits, each: formatPaymentAmount(Math.round(pack.amount / pack.credits)) })), priorityMin: PRIORITY_MIN_INTROS }} />;
}
