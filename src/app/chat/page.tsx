import { redirect } from "next/navigation";
import { auth, authConfigured, signOut } from "@/auth";
import { getDb } from "@/lib/db";
import { touchLastSeen } from "@/lib/presence";
import { listRooms } from "@/lib/chat";
import ChatClient from "./chat-client";

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ reported?: string }> }) {
  if (!authConfigured) redirect("/sign-in");
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  const profile = (await getDb().query<{ active: number }>("SELECT active FROM profiles WHERE user_id = $1", [session.user.id])).rows[0];
  if (!profile?.active) redirect("/join");
  touchLastSeen(session.user.id);
  async function logout() { "use server"; await signOut({ redirectTo: "/" }); }
  const { reported } = await searchParams;
  return <>{reported === "1" && <p role="status" style={{ padding: "12px 20px", margin: 0 }}>Your report was submitted and the conversation is closed.</p>}<ChatClient key="inbox" initialRooms={await listRooms(session.user.id)} selected={null} logout={logout} /></>;
}
