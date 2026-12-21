import Link from "next/link";
import { createAdminRepo } from "@/lib/admin";
import { paiseToRupees } from "@/lib/upi";
import { AdminShell, requireAdmin } from "./admin-shell";
import styles from "./admin.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function AdminHome() {
  await requireAdmin();
  const s = await createAdminRepo().stats();
  const card = (label: string, value: string | number, href?: string, alert = false) => {
    const body = <><strong>{value}</strong><span>{label}</span></>;
    return href ? <Link href={href} className={`${styles.card} ${alert ? styles.alert : ""}`}>{body}</Link> : <div className={styles.card}>{body}</div>;
  };
  return <AdminShell current="/admin">
    <h1>Control room</h1>
    <p className={styles.lede}>Members, matchmaking and money at a glance. Nothing here shows chat messages or quiz answers.</p>
    <div className={styles.cards}>
      {card("Sign-ups", s.users, "/admin/users")}
      {card("Quiz finished", s.profiles, "/admin/users")}
      {card("Started, quiz not finished", s.started, "/admin/users")}
      {card("Active members", s.active, "/admin/users")}
      {card("Suspended", s.suspended, "/admin/users")}
      {card("Likes sent", s.likes)}
      {card("Passes", s.passes)}
      {card("Matches (chats)", s.rooms, "/admin/matching")}
      {card("Chats open", s.openRooms, "/admin/matching")}
      {card("Messages sent", s.messages)}
      {card("Open safety reports", s.openReports, undefined, s.openReports > 0)}
      {card("Paid orders", s.paidOrders, "/admin/upi")}
      {card("Revenue (₹)", paiseToRupees(s.revenuePaise), "/admin/upi")}
      {card("Intros available", s.introsOutstanding)}
      {card("Intros used", s.introsSpent)}
    </div>
    {s.openReports > 0 && <p className={styles.notice}>{s.openReports} safety report{s.openReports > 1 ? "s are" : " is"} open. Review them with <code>npm run safety-reports</code>.</p>}
  </AdminShell>;
}
