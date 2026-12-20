import Link from "next/link";
import type { ReactNode } from "react";
import { LEGAL } from "@/lib/legal";
import styles from "./legal.module.css";

export function LegalPage({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/"><span className="brand-mark" aria-hidden="true" /> {LEGAL.serviceName}</Link>
        <nav aria-label="Legal">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/refunds">Refunds</Link>
        </nav>
      </header>
      <div className={styles.content}>
        <p className={styles.eyebrow}>Legal</p>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.updated}>Last updated {LEGAL.lastUpdated}</p>
        <p className={styles.summary}>{summary}</p>
        <div className={styles.body}>{children}</div>
      </div>
    </main>
  );
}
