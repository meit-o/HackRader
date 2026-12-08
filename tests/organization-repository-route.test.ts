import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(), team: vi.fn(), authorize: vi.fn(), create: vi.fn(),
  source: vi.fn(), query: vi.fn(), reserve: vi.fn(), webhook: vi.fn(), notify: vi.fn()
}));
vi.mock("@/lib/event-access", () => ({ getActiveEventOwner: mocks.owner, getActiveEventAdmin: mocks.owner }));
vi.mock("@/lib/store", () => ({ getTeamById: mocks.team }));
vi.mock("@/lib/database", () => ({ getDataSource: mocks.source }));
vi.mock("@/lib/github-webhook-setup", () => ({ ensureRepoWebhookWithToken: mocks.webhook }));
vi.mock("@/lib/realtime", () => ({ notifyEventStateChanged: mocks.notify }));
vi.mock("@/lib/github-organization", async (original) => ({
  ...await original<typeof import("@/lib/github-organization")>(),
  authorizeOrganizationRepositoryCreation: mocks.authorize,
  createOrganizationRepository: mocks.create
}));

import { POST } from "@/app/api/admin/teams/[id]/organization-repository/route";
import { OrganizationRepositoryError } from "@/lib/github-organization";

const team = { id: "11111111-1111-4111-8111-111111111111", event_id: "event", name: "Team A", github_repo: null };
const params = { params: Promise.resolve({ id: team.id }) };
const requestUrl = `https://hackradar.dev/api/admin/teams/${team.id}/organization-repository`;

function request(organization: unknown = "https://github.com/58hackathon", name = "team-a", origin = "https://hackradar.dev") {
  return new Request(requestUrl, {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ organization, name })
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.owner.mockResolvedValue({
    identity: { login: "account", githubLogin: "github-owner", githubId: 123 }, event: { id: "event" }
  });
  mocks.team.mockResolvedValue(team);
  mocks.authorize.mockResolvedValue("installation-token");
  mocks.query.mockResolvedValueOnce([team]).mockResolvedValueOnce([]);
  const builder = { update: vi.fn(), set: mocks.reserve, where: vi.fn(), execute: vi.fn() };
  builder.update.mockReturnValue(builder);
  mocks.reserve.mockReturnValue(builder);
  builder.where.mockReturnValue(builder);
  mocks.source.mockResolvedValue({
    transaction: (work: (manager: unknown) => Promise<unknown>) => work({ query: mocks.query, createQueryBuilder: () => builder })
  });
  mocks.webhook.mockResolvedValue({ status: "created", url: "https://hackradar.dev/api/github/webhook" });
});

describe("Organization repository creation", () => {
  it.each(["58hackathon", "https://github.com/58hackathon/", "https://github.com/orgs/58hackathon/repositories?type=all"])(
    "authorizes and saves the normalized Organization from %s", async (input) => {
      const response = await POST(request(input), params);
      expect(response.status).toBe(201);
      expect(mocks.authorize).toHaveBeenCalledWith({ organization: "58hackathon", login: "github-owner", githubId: 123 });
      expect(mocks.create).toHaveBeenCalledWith({ organization: "58hackathon", name: "team-a", token: "installation-token" });
      expect(mocks.reserve).toHaveBeenCalledWith({ github_repo: "58hackathon/team-a", github_repo_managed: true });
      expect(mocks.webhook).toHaveBeenCalledWith({ accessToken: "installation-token", githubRepo: "58hackathon/team-a", requestUrl });
      expect((await response.json()).team.github_repo).toBe("58hackathon/team-a");
      expect(mocks.notify).toHaveBeenCalledWith("event");
    }
  );

  it.each([null, 123, "", "https://example.com/org", "https://github.com/org/repo"])(
    "rejects invalid Organization %s before reaching GitHub or the database", async (input) => {
      const response = await POST(request(input), params);
      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain("Organization名または");
      expect(mocks.team).not.toHaveBeenCalled();
      expect(mocks.authorize).not.toHaveBeenCalled();
      expect(mocks.source).not.toHaveBeenCalled();
    }
  );

  it("rejects invalid repository names", async () => {
    expect((await POST(request("58hackathon", "team.git"), params)).status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("requires a same-origin management request", async () => {
    expect((await POST(request("58hackathon", "team-a", "https://evil.example"), params)).status).toBe(403);
    expect(mocks.owner).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("requires the event organizer", async () => {
    mocks.owner.mockResolvedValue(null);
    expect((await POST(request(), params)).status).toBe(403);
    expect(mocks.authorize).not.toHaveBeenCalled();
  });

  it("does not create a repository for another event's team", async () => {
    mocks.team.mockResolvedValue({ ...team, event_id: "other-event" });
    expect((await POST(request(), params)).status).toBe(403);
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("requires Organization ownership even when a URL is entered directly", async () => {
    mocks.authorize.mockRejectedValue(new OrganizationRepositoryError("オーナーとしてログインしてください。", 403));
    expect((await POST(request(), params)).status).toBe(403);
    expect(mocks.source).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("preserves an existing team repository", async () => {
    mocks.team.mockResolvedValue({ ...team, github_repo: "org/existing" });
    expect((await POST(request(), params)).status).toBe(409);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rechecks the team after taking the row lock", async () => {
    mocks.query.mockReset().mockResolvedValueOnce([{ ...team, github_repo: "org/existing" }]);
    expect((await POST(request(), params)).status).toBe(409);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("does not set up a webhook or announce success when GitHub creation fails", async () => {
    mocks.create.mockRejectedValue(new OrganizationRepositoryError("同名のリポジトリがあります。", 409));
    expect((await POST(request(), params)).status).toBe(409);
    expect(mocks.webhook).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});
