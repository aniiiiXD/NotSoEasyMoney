import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createAdminRepo, type AdminResult } from "@/lib/admin";
import { paiseToRupees } from "@/lib/upi";
import { agoLabel, isOnline } from "@/lib/presence";
import { AdminShell, requireAdmin, when } from "../../admin-shell";
import styles from "../../admin.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const field = (form: FormData, name: string) => { const v = form.get(name); return typeof v === "string" ? v : ""; };
function done(result: AdminResult, id: string): never {
  revalidatePath(`/admin/users/${encodeURIComponent(id)}`);
  redirect(`/admin/users/${encodeURIComponent(id)}?${new URLSearchParams({ msg: result.message })}`);
}
async function match(form: FormData) { "use server"; await requireAdmin(); const a = field(form, "a"); done(await createAdminRepo().forceMatch(a, field(form, "b")), a); }
async function suspend(form: FormData) { "use server"; await requireAdmin(); const id = field(form, "id"); done(await createAdminRepo().setActive(id, false), id); }
async function reactivate(form: FormData) { "use server"; await requireAdmin(); const id = field(form, "id"); done(await createAdminRepo().setActive(id, true), id); }
async function grant(form: FormData) { "use server"; await requireAdmin(); const id = field(form, "id"); done(await createAdminRepo().grantIntros(id, Number(field(form, "credits"))), id); }

export default async function MemberPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  await requireAdmin();
  const id = decodeURIComponent((await params).id);
  const { msg } = await searchParams;
  const repo = createAdminRepo();
  const [m, sugg, everyone] = await Promise.all([repo.memberDetail(id), repo.suggestions(id, 15), repo.listMembers()]);
  if (!m) notFound();
  const roomed = new Set(m.rooms.map((r) => r.other_id));
  const others = everyone.filter((o) => o.user_id !== id && o.active === 1 && !roomed.has(o.user_id));
  return <AdminShell current="/admin/users">
    <p className={styles.hint}><Link href="/admin/users">← All members</Link></p>
    <h1>{m.alias}</h1>
    <p className={styles.lede}>{m.age}, {m.gender} · wants {m.seeking.join(", ")} aged {m.min_age}–{m.max_age} · joined {when(m.joined)} · {m.active === 1 ? <span className={styles.tag}>active</span> : <span className={`${styles.tag} ${styles.tagOff}`}>suspended</span>}</p>
    <p className={styles.lede} style={{ marginTop: 8 }}>{isOnline(m.last_active)
      ? <><span className={styles.tag}>online now</span> using the site right now</>
      : m.last_active ? <><span className={`${styles.tag} ${styles.tagMuted}`}>offline</span> last active {agoLabel(m.last_active)} ({when(m.last_active)})</> : <><span className={`${styles.tag} ${styles.tagMuted}`}>never active</span> hasn’t opened discover or chat since tracking began</>}</p>
    <div className={styles.mono}>{m.user_id}</div>
    {msg && <p className={styles.notice} style={{ marginTop: 14 }}>{msg}</p>}
    <div className={styles.row} style={{ margin: "16px 0" }}>
      {m.active === 1 ? <form action={suspend}><input type="hidden" name="id" value={m.user_id} /><button className={`${styles.btn} ${styles.btnWarn}`} type="submit">Suspend</button></form>
        : <form action={reactivate}><input type="hidden" name="id" value={m.user_id} /><button className={styles.btn} type="submit">Reactivate</button></form>}
      <form action={grant}><input type="hidden" name="id" value={m.user_id} /><input type="hidden" name="credits" value="1" /><button className={styles.btn} type="submit">+1 intro</button></form>
      <form action={grant}><input type="hidden" name="id" value={m.user_id} /><input type="hidden" name="credits" value="5" /><button className={styles.btn} type="submit">+5 intros</button></form>
    </div>

    <h2>Match {m.alias} with someone</h2>
    <form className={styles.form} action={match}>
      <input type="hidden" name="a" value={m.user_id} />
      <label>Pick a member<select name="b" required defaultValue="" style={{ minHeight: 38 }}>
        <option value="" disabled>Choose…</option>
        {others.map((o) => <option key={o.user_id} value={o.user_id}>{o.alias} · {o.age}, {o.gender}</option>)}
      </select></label>
      <button className={`${styles.btn} ${styles.btnDark}`} type="submit">Match them</button>
    </form>
    <p className={styles.hint}>Records a like both ways and opens their chat. Refused if either is suspended or has blocked the other.</p>

    <h2>Best fits for {m.alias}</h2>
    {sugg.list.length === 0 ? <p className={styles.hint}>Nobody eligible yet (needs matching gender and age preferences both ways, and 3 shared answers).</p> : <div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th>Member</th><th>Fit</th><th>{m.alias} chose</th><th /></tr></thead>
      <tbody>{sugg.list.map((s) => <tr key={s.user_id}>
        <td><Link href={`/admin/users/${encodeURIComponent(s.user_id)}`}><strong>{s.alias}</strong></Link> · {s.age}, {s.gender}</td>
        <td>{s.score < 0 ? <span className={styles.hint}>preferences only</span> : <><div className={styles.bar2}><i style={{ width: `${Math.round(s.score * 100)}%` }} /></div>{Math.round(s.score * 100)}%</>}</td>
        <td>{s.roomed ? <span className={styles.tag}>matched</span> : s.decision ?? "not seen"}</td>
        <td>{!s.roomed && <form action={match}><input type="hidden" name="a" value={m.user_id} /><input type="hidden" name="b" value={s.user_id} /><button className={styles.btn} type="submit">Match</button></form>}</td>
      </tr>)}</tbody></table></div>}

    <h2>Activity</h2>
    <p className={styles.hint}>Likes sent {m.likes_given} · likes received {m.likes_received} · passes {m.passes_given} · intros left {m.intros_left}</p>
    {m.rooms.length > 0 && <div className={styles.scroll}><table className={styles.table}><thead><tr><th>Chat with</th><th>Status</th><th>Messages</th><th>Opened</th></tr></thead>
      <tbody>{m.rooms.map((r) => <tr key={r.id}><td><Link href={`/admin/users/${encodeURIComponent(r.other_id)}`}>{r.other_alias}</Link></td><td>{r.active === 1 ? <span className={styles.tag}>open</span> : <span className={`${styles.tag} ${styles.tagMuted}`}>closed</span>}</td><td>{r.messages}</td><td>{when(r.created_at)}</td></tr>)}</tbody></table></div>}

    <h2>Payments</h2>
    {m.orders.length === 0 ? <p className={styles.hint}>None.</p> : <div className={styles.scroll}><table className={styles.table}><thead><tr><th>When</th><th>Via</th><th>Status</th><th>₹</th><th>Intros</th></tr></thead>
      <tbody>{m.orders.map((o, i) => <tr key={i}><td>{when(o.created_at)}</td><td>{o.provider}</td><td>{o.status}</td><td>{paiseToRupees(o.amount)}</td><td>{o.credits}</td></tr>)}</tbody></table></div>}

    <h2>How {m.alias} describes themself</h2>
    <p className={styles.hint}>Their quiz answers, for matchmaking only. Messages are never shown here.</p>
    <div className={styles.scroll}><table className={styles.table}><tbody>{m.answers.map((a) => <tr key={a.prompt}><td>{a.prompt}</td><td>{a.answer ?? <span className={styles.hint}>skipped</span>}</td></tr>)}</tbody></table></div>
  </AdminShell>;
}
