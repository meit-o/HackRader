import Link from "next/link";
import { ArrowRight, Github } from "lucide-react";
import { GoogleLogo } from "@/components/google-logo";
import { EntryHeader } from "@/components/entry-header";
import { LandingDashboardDemo } from "@/components/landing-dashboard-demo";
import styles from "./public-entry.module.css";

const features = [
  {
    title: "停滞しているチームに早く気づける",
    body: "GitHubの活動が止まったチームを自動で見つけて知らせるので、声かけのタイミングを逃しません。"
  },
  {
    title: "質問とHelpをひとつの画面に",
    body: "参加者からの質問やHelpリクエストを一元管理。未対応のまま埋もれることがなくなります。"
  },
  {
    title: "導入はログインと連携だけ",
    body: "主催者はGitHubまたはGoogleでログインし、参加者は招待コードで入るだけ。面倒な初期設定は不要です。"
  }
];

export function PublicEntry({ googleConfigured = false }: { googleConfigured?: boolean }) {
  return (
    <div className={styles.page}>
      <EntryHeader>
        <nav className={styles.utilityLinks} aria-label="補助メニュー">
          <Link className={styles.about} href="/about">HackRadarとは</Link>
          <a className={`${styles.about} ${styles.githubHeaderButton} ${styles.githubButton}`} href="/api/auth/github">
            <Github size={18} aria-hidden="true" />
            GitHubでログイン
          </a>
          {googleConfigured && (
            <a className={`${styles.about} ${styles.googleHeaderButton}`} href="/api/auth/google">
              <GoogleLogo className="size-[18px]" />
              Googleでログイン
            </a>
          )}
        </nav>
      </EntryHeader>

      <main className={styles.main}>
        <div className={styles.hero}>
          <div className={styles.intro}>
            <h1>支援が必要なチームに、<span>早く気づく。</span></h1>
            <p>GitHubの開発活動と参加者からの質問を一元管理。ハッカソン運営を、もっとスムーズに。</p>
            <div className={styles.ctaRow}>
              <Link className={styles.primary} href="/?role=admin">
                イベントを主催する
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a className={styles.secondary} href="#demo">
                デモを見る
              </a>
            </div>
          </div>

          <div className={styles.demo} id="demo">
            <LandingDashboardDemo />
            <p className={styles.demoNote}>運営ダッシュボードのイメージ（サンプルデータ）</p>
          </div>
        </div>

        <section className={styles.features} aria-label="HackRadarでできること">
          {features.map((feature) => (
            <div key={feature.title} className={styles.feature}>
              <h2>{feature.title}</h2>
              <p>{feature.body}</p>
            </div>
          ))}
        </section>

        <form action="/" method="get" className={styles.join} aria-labelledby="entry-join-title">
          <input type="hidden" name="flow" value="join" />
          <h2 id="entry-join-title">イベントに参加</h2>
          <p className={styles.joinLead}>参加者は、運営から受け取った招待コードでそのまま入れます。</p>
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
