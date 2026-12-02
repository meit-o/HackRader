import Link from "next/link";
import { ArrowLeft, Github } from "lucide-react";
import { GoogleLogo } from "@/components/google-logo";
import { HackRadarLogo } from "@/components/hackradar-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import styles from "./public-entry.module.css";

export function OrganizerSignIn({
  googleConfigured,
  message
}: {
  googleConfigured: boolean;
  message: string;
}) {
  return (
    <div className={`${styles.page} ${styles.organizerPage}`}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand} aria-label="HackRadar ホーム">
            <span aria-hidden="true"><HackRadarLogo className="size-10" /></span>
            <span>HackRadar</span>
          </Link>
          <ThemeToggle className={styles.themeToggle} />
        </div>
      </header>

      <main className={styles.organizerMain}>
        <Link href="/" className={styles.backLink}>
          <ArrowLeft size={20} aria-hidden="true" />
          トップに戻る
        </Link>

        <div className={styles.organizerLayout}>
          <section className={styles.organizerIntro} aria-labelledby="organizer-title">
            <h1 id="organizer-title">イベントを主催する</h1>
            <p>チームを招待し、当日の開発状況を確認できます。</p>
            <ol className={styles.steps} aria-label="開催までの流れ">
              <li>イベントを作成</li>
              <li>チームを登録して招待</li>
              <li>GitHubリポジトリを接続</li>
            </ol>
          </section>

          <section className={styles.signIn} aria-labelledby="organizer-sign-in-title">
            <h2 id="organizer-sign-in-title">主催者として始める</h2>
            <p>
              {googleConfigured
                ? "GitHubまたはGoogleでログインして、イベントを作成・管理できます。"
                : "GitHubでログインして、イベントを作成・管理できます。"}
            </p>
            <div className={styles.signInActions}>
              <a
                href="/api/auth/github?return_to=%2F%3Frole%3Dadmin"
                className={`${styles.providerButton} ${styles.primary}`}
              >
                <Github size={22} aria-hidden="true" />
                GitHubでログイン
              </a>
              {googleConfigured && (
                <a
                  href="/api/auth/google?return_to=%2F%3Frole%3Dadmin"
                  className={`${styles.providerButton} ${styles.googleButton}`}
                >
                  <GoogleLogo />
                  Googleでログイン
                </a>
              )}
            </div>
            {message && <p role="alert" className={styles.signInMessage}>{message}</p>}
          </section>
        </div>
      </main>
    </div>
  );
}
