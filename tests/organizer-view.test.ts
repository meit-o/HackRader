import { describe, expect, it } from "vitest";
import {
  buildOrganizerAlerts,
  buildOrganizerSummary,
  buildOrganizerTeamRows,
  formatElapsedMinutes,
  sortOrganizerRows
} from "@/lib/organizer-view";
import type {
  ActivityView,
  ContributorView,
  HackVerseState,
  HelpPostView,
  Team,
  TeamMemberView
} from "@/lib/types";

const NOW = new Date("2026-12-04T12:00:00.000Z");

function minutesAgo(minutes: number): string {
  return new Date(NOW.getTime() - minutes * 60_000).toISOString();
}

function team(overrides: Partial<Team> & { id: string; name: string }): Team {
  return {
    event_id: "event-1",
    github_repo: "example/repo",
    score: 0,
    commit_count: 0,
    house_level: 1,
    created_at: minutesAgo(600),
    ...overrides
  };
}

function activity(overrides: Partial<ActivityView> & { team_id: string }): ActivityView {
  return {
    id: `act-${Math.random()}`,
    type: "push",
    message: "pushed",
    score_delta: 0,
    actor_login: null,
    actor_avatar_url: null,
    metadata: {},
    created_at: minutesAgo(10),
    team_name: "",
    ...overrides
  };
}

function helpPost(overrides: Partial<HelpPostView> & { id: string }): HelpPostView {
  return {
    team_id: "team-a",
    title: "help",
    body: "body",
    category: "tech",
    status: "open",
    created_at: minutesAgo(30),
    author_name: "someone",
    author_github: null,
    team_name: "",
    replies: [],
    can_accept: false,
    ...overrides
  };
}

function state(overrides: Partial<HackVerseState>): HackVerseState {
  return {
    teams: [],
    activities: [],
    helpPosts: [],
    members: [],
    contributors: [],
    messages: [],
    updatedAt: NOW.toISOString(),
    ...overrides
  };
}

describe("organizer view", () => {
  it("classifies team status by repo setting and elapsed time", () => {
    const rows = buildOrganizerTeamRows(
      state({
        teams: [
          team({ id: "active", name: "Active", github_repo: "a/b" }),
          team({ id: "stalled", name: "Stalled", github_repo: "a/c" }),
          team({ id: "fresh", name: "Fresh", github_repo: "a/d" }),
          team({ id: "norepo", name: "NoRepo", github_repo: null })
        ],
        activities: [
          activity({ team_id: "active", created_at: minutesAgo(5) }),
          activity({ team_id: "stalled", created_at: minutesAgo(45) })
        ]
      }),
      NOW
    );
    const byId = new Map(rows.map((row) => [row.team.id, row]));
    expect(byId.get("active")?.status).toBe("active");
    expect(byId.get("active")?.minutesSinceLastActivity).toBe(5);
    expect(byId.get("stalled")?.status).toBe("stalled");
    expect(byId.get("stalled")?.minutesSinceLastActivity).toBe(45);
    expect(byId.get("fresh")?.status).toBe("not_started");
    expect(byId.get("fresh")?.minutesSinceLastActivity).toBeNull();
    expect(byId.get("norepo")?.status).toBe("no_repo");
  });

  it("counts raw activity types per team and picks the latest activity", () => {
    const rows = buildOrganizerTeamRows(
      state({
        teams: [team({ id: "a", name: "A", commit_count: 17 })],
        activities: [
          activity({ team_id: "a", type: "push", created_at: minutesAgo(50) }),
          activity({ team_id: "a", type: "push", created_at: minutesAgo(3), message: "latest push" }),
          activity({ team_id: "a", type: "pull_request_opened", created_at: minutesAgo(20) }),
          activity({ team_id: "a", type: "pull_request_merged", created_at: minutesAgo(15) }),
          activity({ team_id: "a", type: "review", created_at: minutesAgo(10) }),
          activity({ team_id: "a", type: "issue_closed", created_at: minutesAgo(8) }),
          activity({ team_id: "other", type: "push", created_at: minutesAgo(1) })
        ]
      }),
      NOW
    );
    const row = rows[0];
    expect(row.commitCount).toBe(17);
    expect(row.pushCount).toBe(2);
    expect(row.pullRequestOpenedCount).toBe(1);
    expect(row.pullRequestMergedCount).toBe(1);
    expect(row.reviewCount).toBe(1);
    expect(row.issueClosedCount).toBe(1);
    expect(row.lastActivityMessage).toBe("latest push");
    expect(row.minutesSinceLastActivity).toBe(3);
  });

  it("counts active members from contributors and totals from members", () => {
    const members: TeamMemberView[] = [
      { team_id: "a", github_username: "u1", display_name: "U1", avatar_url: null },
      { team_id: "a", github_username: "u2", display_name: "U2", avatar_url: null },
      { team_id: "a", github_username: "u3", display_name: "U3", avatar_url: null }
    ];
    const contributors: ContributorView[] = [
      {
        team_id: "a",
        github_username: "u1",
        display_name: "U1",
        avatar_url: null,
        score: 10,
        activity_count: 4,
        commit_count: 4,
        last_active_at: minutesAgo(5)
      },
      {
        team_id: "a",
        github_username: "u2",
        display_name: "U2",
        avatar_url: null,
        score: 0,
        activity_count: 0,
        commit_count: 0,
        last_active_at: minutesAgo(500)
      }
    ];
    const rows = buildOrganizerTeamRows(
      state({ teams: [team({ id: "a", name: "A" })], members, contributors }),
      NOW
    );
    expect(rows[0].memberCount).toBe(3);
    expect(rows[0].activeMemberCount).toBe(1);
  });

  it("sorts by oldest activity first by default and by score on demand", () => {
    const rows = buildOrganizerTeamRows(
      state({
        teams: [
          team({ id: "recent", name: "Recent", score: 10 }),
          team({ id: "old", name: "Old", score: 90 }),
          team({ id: "never", name: "Never", score: 50 })
        ],
        activities: [
          activity({ team_id: "recent", created_at: minutesAgo(2) }),
          activity({ team_id: "old", created_at: minutesAgo(120) })
        ]
      }),
      NOW
    );
    expect(rows.map((row) => row.team.id)).toEqual(["never", "old", "recent"]);
    expect(sortOrganizerRows(rows, "score").map((row) => row.team.id)).toEqual([
      "old",
      "never",
      "recent"
    ]);
  });

  it("summarizes KPIs including open help posts", () => {
    const s = state({
      teams: [
        team({ id: "active", name: "Active" }),
        team({ id: "stalled", name: "Stalled" }),
        team({ id: "norepo", name: "NoRepo", github_repo: null })
      ],
      activities: [
        activity({ team_id: "active", created_at: minutesAgo(10) }),
        activity({ team_id: "stalled", created_at: minutesAgo(90) })
      ],
      helpPosts: [
        helpPost({ id: "h1", status: "open" }),
        helpPost({ id: "h2", status: "open" }),
        helpPost({ id: "h3", status: "solved" })
      ]
    });
    const summary = buildOrganizerSummary(s, buildOrganizerTeamRows(s, NOW));
    expect(summary).toEqual({
      teamCount: 3,
      activeTeamCount: 1,
      stalledTeamCount: 1,
      openHelpCount: 2,
      noRepoTeamCount: 1
    });
  });

  it("builds alerts only for items that need attention", () => {
    const s = state({
      teams: [
        team({ id: "ok", name: "OK" }),
        team({ id: "stalled", name: "Stalled" }),
        team({ id: "norepo", name: "NoRepo", github_repo: null })
      ],
      activities: [
        activity({ team_id: "ok", created_at: minutesAgo(1) }),
        activity({ team_id: "stalled", created_at: minutesAgo(64) })
      ],
      helpPosts: [helpPost({ id: "h1", status: "open" })]
    });
    const alerts = buildOrganizerAlerts(s, buildOrganizerTeamRows(s, NOW));
    expect(alerts).toEqual([
      { kind: "stalled", teamId: "stalled", teamName: "Stalled", minutesSinceLastActivity: 64 },
      { kind: "open_help", count: 1 },
      { kind: "no_repo", teamId: "norepo", teamName: "NoRepo" }
    ]);

    const quiet = state({
      teams: [team({ id: "ok", name: "OK" })],
      activities: [activity({ team_id: "ok", created_at: minutesAgo(1) })]
    });
    expect(buildOrganizerAlerts(quiet, buildOrganizerTeamRows(quiet, NOW))).toEqual([]);
  });

  it("formats elapsed minutes for display", () => {
    expect(formatElapsedMinutes(0)).toBe("0分");
    expect(formatElapsedMinutes(42)).toBe("42分");
    expect(formatElapsedMinutes(60)).toBe("1時間");
    expect(formatElapsedMinutes(75)).toBe("1時間15分");
    expect(formatElapsedMinutes(1500)).toBe("1日1時間");
    expect(formatElapsedMinutes(2880)).toBe("2日");
  });
});
