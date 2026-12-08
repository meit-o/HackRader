import { NextResponse } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resolveResumeSelection, setEventSession } from "@/lib/event-session";
import { SESSION_COOKIE, parseIdentity, type GitHubIdentity } from "@/lib/github-auth";

const mocks = vi.hoisted(() => ({
  query: vi.fn(), role: vi.fn(), team: vi.fn(), owner: vi.fn(),
  joined: vi.fn(), owned: vi.fn()
}));

vi.mock("@/lib/database", () => ({
  isDatabaseConfigured: () => true,
  getDataSource: async () => ({ query: mocks.query })
}));
vi.mock("@/lib/store", () => ({
  getEventMemberRole: mocks.role,
  getMembershipInEvent: mocks.team,
  isEventOwner: mocks.owner,
  isEventAdmin: async (input: { eventId?: string; githubUsername?: string }) =>
    (await mocks.owner(input)) || (await mocks.role(input)) === "admin",
  getEventsJoinedBy: mocks.joined,
  getEventsOwnedBy: mocks.owned
}));

const attendee: GitHubIdentity = {
  githubId: 123,
  login: "alice",
  displayName: "Alice",
  avatarUrl: null,
  role: "participant",
  issuedAt: Math.floor(Date.now() / 1000)
};
const selection = { eventId: "event-b", role: "participant" } as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_SECRET", "event-session-test-key");
  mocks.query.mockResolvedValue([]);
  mocks.role.mockResolvedValue("participant");
  mocks.team.mockResolvedValue({ teamId: "team-b", teamName: "B" });
  mocks.owner.mockResolvedValue(false);
  mocks.joined.mockResolvedValue([]);
  mocks.owned.mockResolvedValue([]);
});

afterEach(() => vi.unstubAllEnvs());

it("restores the last selection for the signed-in GitHub account", async () => {
  mocks.query.mockResolvedValue([selection]);
  expect(await resolveResumeSelection(attendee, null)).toEqual(selection);
  expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("WHERE account_key = $1"), ["github:123"]);
  expect(mocks.team).toHaveBeenCalledWith({ eventId: "event-b", githubUsername: "alice" });
});

it("rejects a saved participant selection after their team membership is removed", async () => {
  mocks.query.mockResolvedValue([selection]);
  mocks.team.mockResolvedValue(null);
  expect(await resolveResumeSelection(attendee, null)).toBeNull();
});

it("rejects a saved organizer selection without current ownership", async () => {
  mocks.query.mockResolvedValue([{ ...selection, role: "admin" }]);
  expect(await resolveResumeSelection(attendee, null)).toBeNull();
});

it("can reuse an existing session only when OAuth returns the same GitHub account", async () => {
  expect(await resolveResumeSelection(attendee, { ...attendee, ...selection })).toEqual(selection);
  expect(await resolveResumeSelection(attendee, { ...attendee, ...selection, githubId: 456 })).toBeNull();
});

it("can open a single existing event but leaves the choice to users with multiple events", async () => {
  mocks.joined.mockResolvedValue([{ id: selection.eventId, role: selection.role }]);
  expect(await resolveResumeSelection(attendee, null)).toEqual(selection);
  mocks.owned.mockResolvedValue([{ id: "event-a" }]);
  expect(await resolveResumeSelection(attendee, null)).toBeNull();
});

it("issues an HttpOnly JWT and remembers explicit event selections", async () => {
  const response = NextResponse.json({});
  await setEventSession(response, attendee, selection);
  const cookie = response.cookies.get(SESSION_COOKIE);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  expect(parseIdentity(cookie?.value)).toMatchObject(selection);
  expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("ON CONFLICT"), ["github:123", "event-b", "participant"]);
});

it("preserves the Google-first account key after linking GitHub", async () => {
  const googleAccount = { ...attendee, login: "google:principal", githubId: 0, googleLinked: true, signInProvider: "google" as const };
  const response = NextResponse.json({});
  await setEventSession(response, googleAccount, { eventId: "event-b", role: "admin" });
  expect(parseIdentity(response.cookies.get(SESSION_COOKIE)?.value)).toMatchObject({ ...googleAccount, role: "admin" });
  expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("ON CONFLICT"), ["google:principal", "event-b", "admin"]);
  mocks.query.mockResolvedValue([{ eventId: "event-b", role: "admin" }]);
  mocks.owner.mockResolvedValue(true);
  expect(await resolveResumeSelection({ ...googleAccount, githubId: 123, signInProvider: undefined }, null))
    .toEqual({ eventId: "event-b", role: "admin" });
});

it("does not store preferences for invite-only guests", async () => {
  const response = NextResponse.json({});
  await setEventSession(response, { ...attendee, githubId: 0 }, { ...selection, role: "mentor" });
  expect(response.cookies.has(SESSION_COOKIE)).toBe(true);
  expect(mocks.query).not.toHaveBeenCalled();
});
