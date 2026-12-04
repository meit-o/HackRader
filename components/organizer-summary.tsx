import { TriangleAlert } from "lucide-react";
import {
  buildOrganizerAlerts,
  buildOrganizerSummary,
  formatElapsedMinutes,
  type OrganizerTeamRow
} from "@/lib/organizer-view";
import type { HackVerseState } from "@/lib/types";

/**
 * 運営ビューの最上段。開いてすぐ全体像と要対応が分かるようにする。
 *
 * KPIはポイントではなく「いま動いているか」で数える。
 * アラート帯は問題があるときだけ出す。ゼロ件なら帯自体を出さず、
 * 「問題なし」を静かに示す。
 */
export function OrganizerSummary({
  state,
  rows
}: {
  state: HackVerseState;
  rows: OrganizerTeamRow[];
}) {
  const summary = buildOrganizerSummary(state, rows);
  const alerts = buildOrganizerAlerts(state, rows);

  const stats: { label: string; value: number; alert?: boolean }[] = [
    { label: "参加チーム", value: summary.teamCount },
    { label: "活動中（15分以内）", value: summary.activeTeamCount },
    { label: "停滞（30分以上）", value: summary.stalledTeamCount, alert: summary.stalledTeamCount > 0 },
    { label: "未回答の質問", value: summary.openHelpCount, alert: summary.openHelpCount > 0 },
    { label: "リポジトリ未接続", value: summary.noRepoTeamCount, alert: summary.noRepoTeamCount > 0 }
  ];

  return (
    <div className="space-y-3">
      <section
        aria-label="状況サマリー"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-5"
      >
        {stats.map((stat) => (
          <div key={stat.label} className="bg-surface px-4 py-3">
            <p className="text-[11px] font-medium leading-4 text-muted">{stat.label}</p>
            <p
              className={`mt-1 font-mono text-2xl font-bold leading-7 ${
                stat.alert ? "text-sun" : "text-ink"
              }`}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </section>

      {alerts.length > 0 && (
        <section
          aria-label="要対応アラート"
          className="rounded-lg border border-sun/40 bg-sun/10 px-4 py-3"
        >
          <ul className="space-y-1.5">
            {alerts.map((alert, index) => (
              <li
                key={
                  alert.kind === "open_help" ? `open-help-${index}` : `${alert.kind}-${alert.teamId}`
                }
                className="flex items-start gap-2 text-sm font-medium text-ink"
              >
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-sun" />
                <span>
                  {alert.kind === "stalled" &&
                    `${alert.teamName} が ${formatElapsedMinutes(alert.minutesSinceLastActivity)}間 活動なし`}
                  {alert.kind === "open_help" && `未回答の質問が ${alert.count}件 あります`}
                  {alert.kind === "no_repo" && `${alert.teamName} のリポジトリが未設定です`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
