import type { HackVerseState, Team } from "@/lib/types";

/**
 * 運営ビュー（主催者向けダッシュボード）専用の集計。
 *
 * ポイントは参加者の動機づけのための加重スコアで、運営の判断材料にはならない。
 * ここでは state に既にある活動記録から「最終活動からの経過時間」と
 * 「種別ごとの素の件数」を導出し、運営が止まっているチームを見つけられるようにする。
 * DB・API は変更せず、画面まで来ている HackVerseState だけで完結させる。
 */

/** 直近何分以内に活動があれば KPI 上「活動中」と数えるか。 */
export const ACTIVE_WINDOW_MINUTES = 15;
/** 最終活動から何分経過したら「停滞」とみなすか。 */
export const STALLED_THRESHOLD_MINUTES = 30;

export type OrganizerTeamStatus = "active" | "stalled" | "not_started" | "no_repo";

export type OrganizerTeamRow = {
  team: Team;
  status: OrganizerTeamStatus;
  /** 最終活動の ISO 時刻。活動がなければ null。 */
  lastActiveAt: string | null;
  /** 最終活動からの経過分。活動がなければ null。 */
  minutesSinceLastActivity: number | null;
  /** 最終活動の内容（メッセージ）。なければ null。 */
  lastActivityMessage: string | null;
  /** チームに記録されているコミット総数（素の数）。 */
  commitCount: number;
  pushCount: number;
  pullRequestOpenedCount: number;
  pullRequestMergedCount: number;
  issueClosedCount: number;
  reviewCount: number;
  /** 活動記録のあるメンバー数。 */
  activeMemberCount: number;
  /** チームのメンバー総数。 */
  memberCount: number;
};

export type OrganizerSummary = {
  teamCount: number;
  /** 直近 ACTIVE_WINDOW_MINUTES 分以内に活動があったチーム数。 */
  activeTeamCount: number;
  stalledTeamCount: number;
  /** status=open のまま未対応の質問数。 */
  openHelpCount: number;
  noRepoTeamCount: number;
};

export type OrganizerAlert =
  | { kind: "stalled"; teamId: string; teamName: string; minutesSinceLastActivity: number }
  | { kind: "open_help"; count: number }
  | { kind: "no_repo"; teamId: string; teamName: string };

function minutesBetween(fromIso: string, now: Date): number | null {
  const from = Date.parse(fromIso);
  if (Number.isNaN(from)) return null;
  return Math.max(0, Math.floor((now.getTime() - from) / 60_000));
}

/**
 * チーム別の状況を導出する。
 * 並びは既定で「最終活動が古い順」（活動のないチームが先頭 = 要対応順）。
 */
export function buildOrganizerTeamRows(
  state: HackVerseState,
  now: Date = new Date()
): OrganizerTeamRow[] {
  const membersByTeam = new Map<string, number>();
  for (const member of state.members) {
    membersByTeam.set(member.team_id, (membersByTeam.get(member.team_id) ?? 0) + 1);
  }

  const activeMembersByTeam = new Map<string, number>();
  for (const contributor of state.contributors) {
    if (contributor.activity_count > 0) {
      activeMembersByTeam.set(
        contributor.team_id,
        (activeMembersByTeam.get(contributor.team_id) ?? 0) + 1
      );
    }
  }

  const rows = state.teams.map((team): OrganizerTeamRow => {
    let lastActivity: { created_at: string; message: string } | null = null;
    let pushCount = 0;
    let pullRequestOpenedCount = 0;
    let pullRequestMergedCount = 0;
    let issueClosedCount = 0;
    let reviewCount = 0;

    for (const activity of state.activities) {
      if (activity.team_id !== team.id) continue;
      switch (activity.type) {
        case "push":
          pushCount += 1;
          break;
        case "pull_request_opened":
          pullRequestOpenedCount += 1;
          break;
        case "pull_request_merged":
          pullRequestMergedCount += 1;
          break;
        case "issue_closed":
          issueClosedCount += 1;
          break;
        case "review":
          reviewCount += 1;
          break;
      }
      if (!lastActivity || Date.parse(activity.created_at) > Date.parse(lastActivity.created_at)) {
        lastActivity = { created_at: activity.created_at, message: activity.message };
      }
    }

    const minutesSinceLastActivity = lastActivity
      ? minutesBetween(lastActivity.created_at, now)
      : null;

    // 停滞はリポジトリ設定済みのチームだけを対象にする。
    // 未設定のチームは「止まっている」のではなく「始まっていない」。
    let status: OrganizerTeamStatus;
    if (!team.github_repo) {
      status = "no_repo";
    } else if (minutesSinceLastActivity === null) {
      status = "not_started";
    } else if (minutesSinceLastActivity >= STALLED_THRESHOLD_MINUTES) {
      status = "stalled";
    } else {
      status = "active";
    }

    return {
      team,
      status,
      lastActiveAt: lastActivity?.created_at ?? null,
      minutesSinceLastActivity,
      lastActivityMessage: lastActivity?.message ?? null,
      commitCount: team.commit_count,
      pushCount,
      pullRequestOpenedCount,
      pullRequestMergedCount,
      issueClosedCount,
      reviewCount,
      activeMemberCount: activeMembersByTeam.get(team.id) ?? 0,
      memberCount: membersByTeam.get(team.id) ?? 0
    };
  });

  return sortOrganizerRows(rows, "attention");
}

export type OrganizerSortMode = "attention" | "score";

/**
 * attention: 最終活動が古い順（活動なしは最古として先頭）。要対応のチームから見るための並び。
 * score: スコアの降順。従来のランキング的な見方をしたいとき用。
 */
export function sortOrganizerRows(
  rows: OrganizerTeamRow[],
  mode: OrganizerSortMode
): OrganizerTeamRow[] {
  const sorted = [...rows];
  if (mode === "score") {
    sorted.sort(
      (a, b) => b.team.score - a.team.score || a.team.name.localeCompare(b.team.name, "ja")
    );
    return sorted;
  }
  sorted.sort((a, b) => {
    const aTime = a.lastActiveAt ? Date.parse(a.lastActiveAt) : 0;
    const bTime = b.lastActiveAt ? Date.parse(b.lastActiveAt) : 0;
    if (aTime !== bTime) return aTime - bTime;
    return a.team.name.localeCompare(b.team.name, "ja");
  });
  return sorted;
}

export function buildOrganizerSummary(
  state: HackVerseState,
  rows: OrganizerTeamRow[]
): OrganizerSummary {
  return {
    teamCount: rows.length,
    activeTeamCount: rows.filter(
      (row) =>
        row.minutesSinceLastActivity !== null &&
        row.minutesSinceLastActivity <= ACTIVE_WINDOW_MINUTES
    ).length,
    stalledTeamCount: rows.filter((row) => row.status === "stalled").length,
    openHelpCount: state.helpPosts.filter((post) => post.status === "open").length,
    noRepoTeamCount: rows.filter((row) => row.status === "no_repo").length
  };
}

/**
 * 要対応アラート。停滞・未回答・未接続がある分だけ返す。
 * ゼロ件なら空配列（= 帯自体を出さない）になる。
 */
export function buildOrganizerAlerts(
  state: HackVerseState,
  rows: OrganizerTeamRow[]
): OrganizerAlert[] {
  const alerts: OrganizerAlert[] = [];

  const stalled = rows
    .filter((row) => row.status === "stalled")
    .sort(
      (a, b) => (b.minutesSinceLastActivity ?? 0) - (a.minutesSinceLastActivity ?? 0)
    );
  for (const row of stalled) {
    alerts.push({
      kind: "stalled",
      teamId: row.team.id,
      teamName: row.team.name,
      minutesSinceLastActivity: row.minutesSinceLastActivity ?? 0
    });
  }

  const openHelpCount = state.helpPosts.filter((post) => post.status === "open").length;
  if (openHelpCount > 0) {
    alerts.push({ kind: "open_help", count: openHelpCount });
  }

  for (const row of rows) {
    if (row.status === "no_repo") {
      alerts.push({ kind: "no_repo", teamId: row.team.id, teamName: row.team.name });
    }
  }

  return alerts;
}

/** 経過分の表示。例: 0分 → "0分"、75分 → "1時間15分"、1500分 → "1日1時間"。 */
export function formatElapsedMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}分`;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (days > 0) {
    return hours > 0 ? `${days}日${hours}時間` : `${days}日`;
  }
  return rest > 0 ? `${hours}時間${rest}分` : `${hours}時間`;
}
