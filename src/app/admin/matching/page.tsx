import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminRepo, type AdminResult } from "@/lib/admin";
import { adviseMatch } from "@/lib/admin-ai";
import { createHydeChat, hydeEnabled, HydeError } from "@/lib/hyde";
import { getDb } from "@/lib/db";
import { AdminShell, requireAdmin, when } from "../admin-shell";
import styles from "../admin.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function done(result: AdminResult, user: string): never {
  revalidatePath("/admin/matching");
  const params = new URLSearchParams({ msg: result.message });
  if (user) params.set("user", user);
  redirect(`/admin/matching?${params}`);
}
const field = (form: FormData, name: string) => { const v = form.get(name); return typeof v === "string" ? v : ""; };

async function match(form: FormData) { "use server"; await requireAdmin(); done(await createAdminRepo().forceMatch(field(form, "a"), field(form, "b")), field(form, "user")); }
async function askAi(form: FormData) {
  "use server"; await requireAdmin();
  const user = field(form, "user");
  if (!hydeEnabled()) done({ ok: false, message: "AI is not configured (HYDE_INFERENCE_API_KEY)." }, user);
  try { done(await adviseMatch(getDb(), user, createHydeChat()), user); }
  catch (error) { if (error instanceof HydeError) done({ ok: false, message: error.message }, user); throw error; }
}
async function closeRoom(form: FormData) { "use server"; await requireAdmin(); done(await createAdminRepo().setRoomActive(field(form, "room_id"), false), field(form, "user")); }
async function openRoom(form: FormData) { "use server"; await requireAdmin(); done(await createAdminRepo().setRoomActive(field(form, "room_id"), true), field(form, "user")); }

export default async function MatchingPage({ searchParams }: { searchParams: Promise<{ user?: string; msg?: string }> }) {
  await requireAdmin();
  const { user = "", msg } = await searchParams;
  const repo = createAdminRepo();
  const [rooms, found, users] = await Promise.all([repo.listRooms(), user ? repo.suggestions(user.trim()) : Promise.resolve(null), repo.listUsers("", 500)]);
  const members = users.filter((u) => u.alias).sort((x, y) => (x.alias ?? "").localeCompare(y.alias ?? "", undefined, { sensitivity: "base" }));
  const options = members.map((u) => <option key={u.user_id} value={u.user_id}>{u.alias} · {u.age}, {u.gender}</option>);
  return <AdminShell current="/admin/matching">
    <h1>Matchmaking</h1>
    <p className={styles.lede}>Introduce two members yourself, close or reopen chats, and see who the app would rank best for someone. Scores are for you only and are never shown to members.</p>
    {msg && <p className={styles.notice}>{msg}</p>}

    <h2>Introduce two members</h2>
    <form className={styles.form} action={match}>
      <input type="hidden" name="user" value={user} />
      <label>First member<select name="a" required defaultValue={user}><option value="" disabled>Choose a member…</option>{options}</select></label>
      <label>Second member<select name="b" required defaultValue=""><option value="" disabled>Choose a member…</option>{options}</select></label>
      <button className={`${styles.btn} ${styles.btnDark}`} type="submit">Match them</button>
    </form>
    <p className={styles.hint}>Records a like both ways and opens the chat. Refused if either is suspended or has blocked the other.</p>

    <h2>Best matches for a member</h2>
    <form className={styles.form} method="get">
      <label>Member<select name="user" defaultValue={user}><option value="" disabled>Choose a member…</option>{options}</select></label>
      <button className={styles.btn} type="submit">Show</button>
    </form>
    {found && (found.me === null ? <p className={styles.hint}>No profile for that id.</p> : <>
      <form action={askAi} className={styles.row} style={{ margin: "8px 0" }}><input type="hidden" name="user" value={user} /><button className={`${styles.btn} ${styles.btnDark}`} type="submit">Ask AI who fits best</button><span className={styles.hint}>Sends only age, gender and quiz answers (no names or ids) to Hyde.</span></form>
      <p className={styles.hint}>Top matches for <strong>{found.me.alias}</strong> by the app’s own eligibility rules and similarity score.</p>
      {found.list.length === 0 ? <p className={styles.hint}>Nobody eligible yet.</p> : <div className={styles.scroll}><table className={styles.table}>
        <thead><tr><th>Member</th><th>Score</th><th>{found.me.alias} chose</th><th /></tr></thead>
        <tbody>{found.list.map((s) => <tr key={s.user_id}>
          <td><strong>{s.alias}</strong> · {s.age}, {s.gender}<div className={styles.mono}>{s.user_id}</div></td>
          <td>{s.score < 0 ? <span className={styles.hint}>preferences only</span> : <><div className={styles.bar2}><i style={{ width: `${Math.round(s.score * 100)}%` }} /></div>{Math.round(s.score * 100)}%</>}</td>
          <td>{s.roomed ? <span className={styles.tag}>matched</span> : s.decision ?? "not seen"}</td>
          <td>{!s.roomed && <form action={match}><input type="hidden" name="user" value={user} /><input type="hidden" name="a" value={user} /><input type="hidden" name="b" value={s.user_id} /><button className={styles.btn} type="submit">Match</button></form>}</td>
        </tr>)}</tbody></table></div>}
    </>)}

    <h2>Chats</h2>
    <p className={styles.hint}>Newest 60. Message text is not shown.</p>
    <div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th>Pair</th><th>Status</th><th>Messages</th><th>Last message</th><th>Opened</th><th /></tr></thead>
      <tbody>{rooms.map((r) => <tr key={r.id}>
        <td><strong>{r.a_alias}</strong> + <strong>{r.b_alias}</strong><div className={styles.mono}>{r.a_id}<br />{r.b_id}</div></td>
        <td>{r.active === 1 ? <span className={styles.tag}>open</span> : <span className={`${styles.tag} ${styles.tagMuted}`}>closed</span>}</td>
        <td>{r.messages}</td><td>{when(r.last_message_at)}</td><td>{when(r.created_at)}</td>
        <td>{r.active === 1
          ? <form action={closeRoom}><input type="hidden" name="room_id" value={r.id} /><input type="hidden" name="user" value={user} /><button className={`${styles.btn} ${styles.btnWarn}`} type="submit">Close</button></form>
          : <form action={openRoom}><input type="hidden" name="room_id" value={r.id} /><input type="hidden" name="user" value={user} /><button className={styles.btn} type="submit">Reopen</button></form>}</td>
      </tr>)}{rooms.length === 0 && <tr><td colSpan={6}>No chats yet.</td></tr>}</tbody>
    </table></div>
    <p className={styles.hint}><Link href="/admin/users">← Members</Link></p>
  </AdminShell>;
}
