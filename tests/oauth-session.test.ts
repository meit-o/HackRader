import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { finishLogin } from "@/lib/oauth-session";
import { parseIdentity, SESSION_COOKIE, type GitHubIdentity } from "@/lib/github-auth";

const mocks = vi.hoisted(() => ({ resume: vi.fn() }));
vi.mock("@/lib/event-session", () => ({ resolveResumeSelection: mocks.resume }));

const origin = "https://www.hackradar.dev";
const identity: GitHubIdentity = {
  githubId: 0,
  login: "google:test-account",
  displayName: "Organizer",
  avatarUrl: null,
  googleLinked: true,
  signInProvider: "google",
  role: "participant",
  issuedAt: Math.floor(Date.now() / 1000)
};

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "oauth-session-test-secret");
  mocks.resume.mockReset().mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

it("takes a first Google sign-in to event creation with a valid session", async () => {
  const response = await finishLogin(origin, "/", identity, null);
  expect(response.headers.get("location")).toBe(`${origin}/?role=admin&logged_in=1`);
  expect(parseIdentity(response.cookies.get(SESSION_COOKIE)?.value)).toMatchObject({
    login: identity.login, signInProvider: "google", role: "participant"
  });
});

it("resumes an authorized event for a returning Google organizer", async () => {
  mocks.resume.mockResolvedValue({ eventId: "owned-event", role: "admin" });
  const response = await finishLogin(origin, "/", identity, null);
  expect(response.headers.get("location")).toBe(`${origin}/dashboard?logged_in=1`);
  expect(parseIdentity(response.cookies.get(SESSION_COOKIE)?.value)).toMatchObject({
    eventId: "owned-event", role: "admin"
  });
});

it("preserves an explicit invitation after Google sign-in", async () => {
  const invitation = "/?role=mentor&code=INVITE";
  const response = await finishLogin(origin, invitation, identity, null);
  expect(response.headers.get("location")).toBe(`${origin}${invitation}&logged_in=1`);
  expect(mocks.resume).not.toHaveBeenCalled();
});
