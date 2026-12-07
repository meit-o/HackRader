import {
  Activity,
  GitBranch,
  GitPullRequest,
  Github,
  MessageSquare,
  Users
} from "lucide-react";
import styles from "./landing-dashboard-demo.module.css";

/**
 * ランディングページ用のダッシュボードモック。
 * 実データではなく、架空のサンプルデータで製品の見え方だけを示す。
 * スクリーンリーダーには「デモ画面のイメージ」として一括で伝える。
 */

const kpis = [
  { label: "参加チーム", value: "12", unit: "チーム" },
  { label: "参加者", value: "47", unit: "名" },
  { label: "本日のコミット", value: "132", unit: "件" },
  { label: "未対応のHelp", value: "3", unit: "件", alert: true }
];

const teamActivity = [
  { name: "Team Nova", commits: 42 },
  { name: "Team Pixel", commits: 35 },
  { name: "Team Orbit", commits: 28 },
  { name: "Team Flux", commits: 19 },
  { name: "Team Echo", commits: 8 },
  { name: "Team Kite", commits: 3 }
];

const supportTeams = [
  { name: "Team Kite", status: "要対応", detail: "最終活動 2時間前", tone: "danger" },
  { name: "Team Echo", status: "停滞気味", detail: "最終活動 55分前", tone: "warn" },
  { name: "Team Flux", status: "確認中", detail: "Help対応中", tone: "info" }
] as const;

const helpRequests = [
  { title: "デプロイ環境でエラーが出ます", team: "Team Echo", time: "12分前", status: "未対応" },
  { title: "APIキーの発行方法を教えてください", team: "Team Flux", time: "26分前", status: "対応中" },
  { title: "審査用アカウントを追加したい", team: "Team Kite", time: "48分前", status: "未対応" }
];

const githubActivity = [
  { icon: GitPullRequest, text: "Team Nova が PR #24 を作成", time: "3分前" },
  { icon: Github, text: "Team Pixel が main にプッシュ", time: "9分前" },
  { icon: GitBranch, text: "Team Orbit がブランチ feature/map を作成", time: "17分前" }
];

const feed = [
  { text: "Team Nova が質問に回答しました", time: "2分前" },
  { text: "Team Pixel が進捗を更新しました", time: "8分前" },
  { text: "メンターが Team Flux のHelpに対応開始", time: "15分前" },
  { text: "Team Orbit が新しいリポジトリを連携", time: "23分前" }
];

export function LandingDashboardDemo() {
  const maxCommits = Math.max(...teamActivity.map((team) => team.commits));

  return (
    <div
      className={styles.window}
      role="img"
      aria-label="HackRadarの運営ダッシュボードのデモ画面。チーム数や参加者数、GitHubの活動、支援が必要なチームやHelpリクエストがひとつの画面に並んでいます。"
    >
      <div aria-hidden="true">
        <div className={styles.titlebar}>
          <span className={styles.dots}>
            <span />
            <span />
            <span />
          </span>
          <span className={styles.titlebarText}>HackRadar ― 運営ダッシュボード</span>
          <span className={styles.live}>
            <span className={styles.liveDot} />
            LIVE
          </span>
        </div>

        <div className={styles.body}>
          <p className={styles.eventName}>サンプルハッカソン 2026</p>

          <div className={styles.kpis}>
            {kpis.map((kpi) => (
              <div key={kpi.label} className={styles.kpi}>
                <span className={styles.kpiLabel}>{kpi.label}</span>
                <span className={`${styles.kpiValue} ${"alert" in kpi && kpi.alert ? styles.kpiAlert : ""}`}>
                  {kpi.value}
                  <span className={styles.kpiUnit}>{kpi.unit}</span>
                </span>
              </div>
            ))}
          </div>

          <div className={styles.grid}>
            <div className={styles.column}>
              <section className={styles.panel}>
                <h3 className={styles.panelTitle}>
                  <Activity size={13} aria-hidden="true" />
                  チーム別の開発活動（コミット数）
                </h3>
                <ul className={styles.bars}>
                  {teamActivity.map((team) => (
                    <li key={team.name} className={styles.barRow}>
                      <span className={styles.barName}>{team.name}</span>
                      <span className={styles.barTrack}>
                        <span
                          className={`${styles.barFill} ${team.commits <= 8 ? styles.barFillLow : ""}`}
                          style={{ width: `${Math.max(6, (team.commits / maxCommits) * 100)}%` }}
                        />
                      </span>
                      <span className={styles.barValue}>{team.commits}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className={styles.panel}>
                <h3 className={styles.panelTitle}>
                  <Github size={13} aria-hidden="true" />
                  GitHubの活動履歴
                </h3>
                <ul className={styles.list}>
                  {githubActivity.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.text} className={styles.listRow}>
                        <Icon size={13} aria-hidden="true" className={styles.listIcon} />
                        <span className={styles.listText}>{item.text}</span>
                        <span className={styles.listTime}>{item.time}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>

            <div className={styles.column}>
              <section className={styles.panel}>
                <h3 className={styles.panelTitle}>
                  <Users size={13} aria-hidden="true" />
                  支援が必要なチーム
                </h3>
                <ul className={styles.list}>
                  {supportTeams.map((team) => (
                    <li key={team.name} className={styles.listRow}>
                      <span className={styles.listText}>
                        <span className={styles.teamName}>{team.name}</span>
                        <span className={styles.teamDetail}>{team.detail}</span>
                      </span>
                      <span className={`${styles.chip} ${styles[`chip_${team.tone}`]}`}>{team.status}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className={styles.panel}>
                <h3 className={styles.panelTitle}>
                  <MessageSquare size={13} aria-hidden="true" />
                  Helpリクエスト
                </h3>
                <ul className={styles.list}>
                  {helpRequests.map((req) => (
                    <li key={req.title} className={styles.listRow}>
                      <span className={styles.listText}>
                        <span className={styles.teamName}>{req.title}</span>
                        <span className={styles.teamDetail}>{req.team}・{req.time}</span>
                      </span>
                      <span className={`${styles.chip} ${req.status === "未対応" ? styles.chip_danger : styles.chip_info}`}>
                        {req.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className={styles.panel}>
                <h3 className={styles.panelTitle}>
                  <Activity size={13} aria-hidden="true" />
                  アクティビティ
                </h3>
                <ul className={styles.list}>
                  {feed.map((item) => (
                    <li key={item.text} className={styles.listRow}>
                      <span className={styles.feedDot} />
                      <span className={styles.listText}>{item.text}</span>
                      <span className={styles.listTime}>{item.time}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
