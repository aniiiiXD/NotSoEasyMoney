import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminRepo, type AdminResult } from "@/lib/admin";
import { agoLabel, isOnline } from "@/lib/presence";
import { AdminShell, requireAdmin, when } from "../admin-shell";
import styles from "../admin.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function done(result: AdminResult, q: string): never {
  revalidatePath("/admin/users");
  const params = new URLSearchParams({ msg: result.message });
  if (q) params.set("q", q);
  redirect(`/admin/users?${params}`);
}
const field = (form: FormData, name: string) => { const v = form.get(name); return typeof v === "string" ? v : ""; };

async function suspend(form: FormData) { "use server"; await requireAdmin(); done(await createAdminRepo().setActive(field(form, "user_id"), false), field(form, "q")); }
async function reactivate(form: FormData) { "use server"; await requireAdmin(); done(await createAdminRepo().setActive(field(form, "user_id"), true), field(form, "q")); }
async function grant(form: FormData) { "use server"; await requireAdmin(); done(await createAdminRepo().grantIntros(field(form, "user_id"), Number(field(form, "credits"))), field(form, "q")); }
async function resetPasses(form: FormData) { "use server"; await requireAdmin(); done(await createAdminRepo().resetPasses(field(form, "user_id")), field(form, "q")); }

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; msg?: string }> }) {
  await requireAdmin();
  const { q = "", msg } = await searchParams;
  const users = await createAdminRepo().listUsers(q, 500);
  const hidden = (id: string) => <><input type="hidden" name="user_id" value={id} /><input type="hidden" name="q" value={q} /></>;
  return <AdminShell current="/admin/users">
    <h1>Members</h1>
    <p className={styles.lede}>Suspending hides a member from matching and closes their access to chats; it can be undone. Granted introductions are free credits and are not counted as revenue.</p>
    {msg && <p className={styles.notice}>{msg}</p>}
    <form className={styles.form} method="get">
      <label>Search by nickname or user id<input name="q" defaultValue={q} placeholder="Moonlit Fox" /></label>
      <button className={`${styles.btn} ${styles.btnDark}`} type="submit">Search</button>
      {q && <Link className={styles.btn} href="/admin/users">Clear</Link>}
    </form>
    <p className={styles.hint}>{users.length} shown (newest first, max 500).</p>
    <div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th>Member</th><th>Profile</th><th>Phone</th><th>Status</th><th>Intros left</th><th>Likes</th><th>Chats</th><th>Reports</th><th>Last active</th><th>Joined</th><th>Actions</th></tr></thead>
      <tbody>{users.map((u) => <tr key={u.user_id}>
        <td>{u.alias ? <Link href={`/admin/users/${encodeURIComponent(u.user_id)}`}><strong>{u.alias}</strong></Link> : <strong>—</strong>}<div className={styles.mono}>{u.user_id}</div></td>
        <td>{u.age ? `${u.age}, ${u.gender}` : "No profile"}</td>
        <td>{u.phone ?? "—"}</td>
        <td>{u.active === null ? <span className={`${styles.tag} ${styles.tagMuted}`}>no profile</span> : u.active === 1 ? <><span className={styles.tag}>active</span>{u.finished === false && <> <span className={`${styles.tag} ${styles.tagMuted}`}>quiz not done</span></>}</> : <span className={`${styles.tag} ${styles.tagOff}`}>suspended</span>}</td>
        <td>{u.intros_left}</td><td>{u.likes_given}</td><td>{u.rooms}</td><td>{u.reports_against || "—"}</td><td>{u.last_active ? <>{isOnline(u.last_active) && <><span className={styles.tag}>online</span> </>}{agoLabel(u.last_active)}</> : <span className={`${styles.tag} ${styles.tagMuted}`}>never</span>}</td><td>{when(u.joined)}</td>
        <td><div className={styles.row}>
          {u.active === 1 && <form action={suspend}>{hidden(u.user_id)}<button className={`${styles.btn} ${styles.btnWarn}`} type="submit">Suspend</button></form>}
          {u.active === 0 && <form action={reactivate}>{hidden(u.user_id)}<button className={styles.btn} type="submit">Reactivate</button></form>}
          {u.active !== null && <>
            <form action={grant}>{hidden(u.user_id)}<input type="hidden" name="credits" value="1" /><button className={styles.btn} type="submit">+1 intro</button></form>
            <form action={grant}>{hidden(u.user_id)}<input type="hidden" name="credits" value="5" /><button className={styles.btn} type="submit">+5</button></form>
            <form action={resetPasses}>{hidden(u.user_id)}<button className={styles.btn} type="submit">Reset passes</button></form>
            <Link className={`${styles.btn} ${styles.btnDark}`} href={`/admin/users/${encodeURIComponent(u.user_id)}`}>Open &amp; match</Link>
          </>}
        </div></td>
      </tr>)}</tbody>
    </table></div>
  </AdminShell>;
}
