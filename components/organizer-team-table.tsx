"use client";

import { useState } from "react";
import { clsx } from "clsx";
import {
  formatElapsedMinutes,
  sortOrganizerRows,
  type OrganizerSortMode,
  type OrganizerTeamRow,
  type OrganizerTeamStatus
} from "@/lib/organizer-view";

const STATUS_CHIP: Record<OrganizerTeamStatus, { label: string; className: string }> = {
  active: { label: "活動中", className: "bg-pulse/15 text-pulse" },
  stalled: { label: "停滞", className: "bg-sun/15 text-sun" },
  not_started: { label: "未開始", className: "bg-paper2 text-muted" },
  no_repo: { label: "リポジトリ未設定", className: "bg-sun/15 text-sun" }
};

/**
 * 運営ビューの主役。1チーム1行で、主指標はスコアではなく最終活動からの経過時間。
 * 並びは既定で「最終活動が古い順」（要対応が上）。スコアは右端の参考列に降ろす。
 */
export function OrganizerTeamTable({ rows }: { rows: OrganizerTeamRow[] }) {
  const [sortMode, setSortMode] = useState<OrganizerSortMode>("attention");
  const sorted = sortOrganizerRows(rows, sortMode);

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 className="text-sm font-bold tracking-tight text-ink">チーム状況</h2>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            最終活動が古い順に並んでいます。止まっているチームから確認できます。
          </p>
        </div>
        <div
          className="flex overflow-hidden rounded-md border border-line text-xs font-medium"
          role="group"
          aria-label="並び替え"
        >
          {(
            [
              { mode: "attention", label: "要対応順" },
              { mode: "score", label: "スコア順" }
            ] as const
          ).map((option) => (
            <button
              key={option.mode}
              type="button"
              onClick={() => setSortMode(option.mode)}
              aria-pressed={sortMode === option.mode}
              className={clsx(
                "px-3 py-1.5 transition-colors",
                sortMode === option.mode
                  ? "bg-ink text-paper"
                  : "bg-surface text-muted hover:bg-sand"
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="px-4 py-2 font-medium">状態</th>
              <th scope="col" className="px-3 py-2 font-medium">チーム</th>
              <th scope="col" className="px-3 py-2 font-medium">最終活動</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">コミット</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">PR作成</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">PRマージ</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">レビュー</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">活動メンバー</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">スコア（参考）</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-sm text-muted">
                  まだチームが登録されていません。
                </td>
              </tr>
            ) : (
              sorted.map((row) => {
                const chip = STATUS_CHIP[row.status];
                return (
                  <tr
                    key={row.team.id}
                    className={clsx(
                      "transition-colors",
                      row.status === "stalled" ? "bg-sun/5" : "hover:bg-sand/60"
                    )}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <span
                        className={clsx(
                          "inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          chip.className
                        )}
                      >
                        {chip.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="whitespace-nowrap font-semibold text-ink">{row.team.name}</p>
                      <p className="whitespace-nowrap text-xs text-muted">
                        メンバー{row.memberCount}人
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      {row.minutesSinceLastActivity !== null ? (
                        <>
                          <p className="whitespace-nowrap font-mono text-base font-bold text-ink">
                            {formatElapsedMinutes(row.minutesSinceLastActivity)}前
                          </p>
                          <p className="max-w-56 truncate text-xs text-muted">
                            {row.lastActivityMessage}
                          </p>
                        </>
                      ) : (
                        <p className="whitespace-nowrap text-xs text-muted">
                          {row.status === "no_repo" ? "—" : "まだ活動がありません"}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink">{row.commitCount}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink">
                      {row.pullRequestOpenedCount}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink">
                      {row.pullRequestMergedCount}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink">{row.reviewCount}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink">
                      {row.activeMemberCount}
                      <span className="text-muted"> / {row.memberCount}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-muted">
                      {row.team.score}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
