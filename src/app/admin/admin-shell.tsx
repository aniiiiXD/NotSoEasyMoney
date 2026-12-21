import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/admin";
import styles from "./admin.module.css";

export async function requireAdmin(): Promise<string> {
  const id = (await auth())?.user?.id;
  if (!isAdmin(id)) redirect("/");
  return id as string;
}

const links = [
  ["/admin", "Overview"], ["/admin/users", "Members"], ["/admin/matching", "Matchmaking"], ["/admin/upi", "Payments"],
  ["/admin/support", "Support"], ["/admin/referrals", "Referrals"], ["/admin/observability", "Health"],
] as const;

export function AdminShell({ current, children }: { current: string; children: React.ReactNode }) {
  return <main className={styles.page}>
    <nav className={styles.bar}>
      <Link href="/" className={styles.brand}>Mystery Match</Link>
      {links.map(([href, label]) => <Link key={href} href={href} className={`${styles.nav} ${href === current ? styles.navOn : ""}`}>{label}</Link>)}
    </nav>
    <div className={styles.main}>{children}</div>
  </main>;
}

export function when(value: string | Date | null): string {
  return value ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "—";
}
