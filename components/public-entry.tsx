import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GoogleLogo } from "@/components/google-logo";
import { HackRadarLogo } from "@/components/hackradar-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import styles from "./public-entry.module.css";

export function PublicEntry({ googleConfigured = false }: { googleConfigured?: boolean }) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brand}>
            <span aria-hidden="true"><HackRadarLogo className="size-9" /></span>
            <span>HackRadar</span>
          </div>
          <div className={styles.utility}>
            <nav className={styles.utilityLinks} aria-label="補助メニュー">
              <Link className={styles.about} href="/about">HackRadarとは</Link>
              <a className={styles.about} href="/api/auth/github">GitHubでログイン</a>
              {googleConfigured && (
                <a className={`${styles.about} ${styles.googleHeaderButton}`} href="/api/auth/google">
                  <GoogleLogo className="size-[18px]" />
                  Googleでログイン
                </a>
              )}
            </nav>
            <ThemeToggle className={styles.themeToggle} />
          </div>
        </div>
      </header>

      <main className={styles.layout}>
        <div className={styles.intro}>
          <h1>支援が必要なチームに、<span>早く気づく。</span></h1>
          <p>GitHubの活動と参加者からの質問を、ひとつの画面で確認。</p>
          <Link className={styles.primary} href="/?role=admin">
            イベントを主催する
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>

        <form action="/" method="get" className={styles.join} aria-labelledby="entry-join-title">
          <input type="hidden" name="flow" value="join" />
          <h2 id="entry-join-title">イベントに参加</h2>
          <label htmlFor="entry-invite-code">招待コード</label>
          <input
            className={styles.code}
            id="entry-invite-code"
            name="code"
            placeholder="ABCD-1234"
            pattern={String.raw`.*\S.*`}
            title="運営から受け取った招待コードを入力してください。"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
          />
          <button className={styles.primary} type="submit">招待コードで参加する</button>
        </form>
      </main>
    </div>
  );
}
