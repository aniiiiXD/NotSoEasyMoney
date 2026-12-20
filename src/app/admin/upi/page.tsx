import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { createUpiRepo, isUpiAdmin, paiseToRupees } from "@/lib/upi";
import styles from "../referrals/referrals.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  if (!isUpiAdmin((await auth())?.user?.id)) redirect("/");
}
async function approve(formData: FormData) {
  "use server";
  await requireAdmin();
  const id = formData.get("order_id");
  if (typeof id === "string") await createUpiRepo().approve(id);
  revalidatePath("/admin/upi");
}
async function reject(formData: FormData) {
  "use server";
  await requireAdmin();
  const id = formData.get("order_id");
  if (typeof id === "string") await createUpiRepo().reject(id);
  revalidatePath("/admin/upi");
}

export default async function UpiAdminPage() {
  await requireAdmin();
  const repo = createUpiRepo();
  const [awaiting, credits] = await Promise.all([repo.listAwaiting(), repo.listUnmatchedCredits()]);
  const when = (value: string | Date) => new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  return <main className={styles.page}>
    <header className={styles.header}><Link href="/">Mystery Match</Link><Link href="/admin/referrals">Referral links</Link></header>
    <div className={styles.content}>
      <h1>UPI payments to confirm</h1>
      <p className={styles.intro}>Members who paid and sent a reference number (UTR) that no bank alert has matched yet. Approve only after you see the exact amount and UTR in your bank app.</p>
      {awaiting.length === 0 ? <p className={styles.intro}>Nothing waiting.</p> : <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr style={{ textAlign: "left" }}><th>Submitted</th><th>Amount</th><th>Introductions</th><th>UTR</th><th /></tr></thead>
        <tbody>{awaiting.map(order => <tr key={order.order_id} style={{ borderTop: "1px solid #e8e6e1" }}>
          <td>{when(order.utr_submitted_at)}</td><td>₹{paiseToRupees(order.amount)}</td><td>{order.credits}</td><td><code>{order.upi_utr}</code></td>
          <td style={{ display: "flex", gap: 8, padding: "8px 0" }}>
            <form action={approve}><input type="hidden" name="order_id" value={order.order_id} /><button type="submit">Approve</button></form>
            <form action={reject}><input type="hidden" name="order_id" value={order.order_id} /><button type="submit">Reject</button></form>
          </td></tr>)}</tbody>
      </table>}
      <h2 style={{ marginTop: 40 }}>Bank credits not yet matched (14 days)</h2>
      <p className={styles.intro}>Money seen in forwarded bank alerts with no matching member submission. A member may simply not have entered their UTR yet.</p>
      {credits.length === 0 ? <p className={styles.intro}>None.</p> : <ul>{credits.map(credit => <li key={credit.utr}>{when(credit.received_at)} · ₹{paiseToRupees(credit.amount)} · <code>{credit.utr}</code></li>)}</ul>}
    </div>
  </main>;
}
