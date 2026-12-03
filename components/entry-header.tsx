import type { ReactNode } from "react";
import Link from "next/link";
import { HackRadarLogo } from "@/components/hackradar-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import styles from "./public-entry.module.css";

export function EntryHeader({ children }: { children?: ReactNode }) {
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <Link href="/" className={styles.brand} aria-label="HackRadar ホーム">
          <span aria-hidden="true"><HackRadarLogo className="size-10" /></span>
          <span>HackRadar</span>
        </Link>
        <div className={styles.utility}>
          {children}
          <ThemeToggle className={styles.themeToggle} />
        </div>
      </div>
    </header>
  );
}
