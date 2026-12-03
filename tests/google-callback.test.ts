import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: new Map<string, { value: string }>(),
  readGoogleProfile: vi.fn(),
  identityFromGoogle: vi.fn(),
  finishLogin: vi.fn(),
  parseIdentity: vi.fn()
}));
vi.mock("next/headers", () => ({ cookies: async () => mocks.cookies }));
vi.mock("@/lib/google-config", () => ({ isGoogleAuthConfigured: () => true }));
vi.mock("@/lib/google-oauth", () => ({
  GOOGLE_FLOW_COOKIE: "google-flow",
  readGoogleFlow: (value?: string) => value ? JSON.parse(value) : null,
  readGoogleProfile: mocks.readGoogleProfile
}));
vi.mock("@/lib/google-accounts", () => ({
  identityFromGoogle: mocks.identityFromGoogle,
  LoginLinkConflict: class extends Error {}
}));
vi.mock("@/lib/github-auth", () => ({ SESSION_COOKIE: "session", parseIdentity: mocks.parseIdentity }));
vi.mock("@/lib/oauth-session", () => ({ finishLogin: mocks.finishLogin }));

import { GET } from "@/app/api/auth/google/callback/route";
import { NextResponse } from "next/server";

const flow = { state: "expected", verifier: "verifier", nonce: "nonce", returnTo: "/?role=admin" };
const profile = { subject: "subject", name: "Google user" };
const origin = "https://www.hackradar.dev";
const callback = (state: string) => GET(new Request(`${origin}/api/auth/google/callback?state=${state}&code=code`));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.cookies.clear();
  mocks.cookies.set("google-flow", { value: JSON.stringify(flow) });
  mocks.parseIdentity.mockReturnValue(null);
  mocks.readGoogleProfile.mockResolvedValue(profile);
  mocks.identityFromGoogle.mockResolvedValue({ login: "google:app-id", googleLinked: true, githubId: 0 });
  mocks.finishLogin.mockImplementation(async () => NextResponse.redirect(`${origin}/?role=admin`));
});

afterEach(() => vi.restoreAllMocks());

it("rejects a mismatched state before exchanging the code", async () => {
  const response = await callback("unexpected");
  expect(response.headers.get("location")).toContain("auth_error=state_mismatch");
  expect(mocks.readGoogleProfile).not.toHaveBeenCalled();
});

it("signs in a Google-only user at the organizer entry", async () => {
  await callback("expected");
  expect(mocks.identityFromGoogle).toHaveBeenCalledWith(profile, undefined);
  expect(mocks.finishLogin).toHaveBeenCalledWith(origin, "/?role=admin", expect.objectContaining({ login: "google:app-id" }), null);
});

it("rejects linking if the original GitHub session changed", async () => {
  mocks.cookies.set("google-flow", { value: JSON.stringify({ ...flow, linkTo: "original" }) });
  mocks.parseIdentity.mockReturnValue({ login: "different", githubId: 42 });
  const response = await callback("expected");
  expect(response.headers.get("location")).toContain("auth_error=link_invalid");
  expect(mocks.identityFromGoogle).not.toHaveBeenCalled();
});

it("links only to the GitHub session that started the flow", async () => {
  const owner = { login: "original", githubId: 42, role: "admin", eventId: "event" };
  mocks.cookies.set("google-flow", { value: JSON.stringify({ ...flow, linkTo: owner.login }) });
  mocks.parseIdentity.mockReturnValue(owner);
  await callback("expected");
  expect(mocks.identityFromGoogle).toHaveBeenCalledWith(profile, owner);
});

it("records the provider failure code without token response details", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.readGoogleProfile.mockRejectedValue({ response: { status: 401, data: {
    error: "invalid_client", error_description: "sensitive provider details"
  } } });
  const response = await callback("expected");
  expect(response.headers.get("location")).toContain("auth_error=google_failed");
  expect(log).toHaveBeenCalledWith("Google sign-in failed", {
    stage: "provider", code: "invalid_client", status: 401
  });
  expect(mocks.identityFromGoogle).not.toHaveBeenCalled();
});

it("identifies storage failures without logging the account profile", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.identityFromGoogle.mockRejectedValue({ code: "42P01", detail: profile });
  const response = await callback("expected");
  expect(response.headers.get("location")).toContain("auth_error=google_failed");
  expect(log).toHaveBeenCalledWith("Google sign-in failed", {
    stage: "account", code: "42P01", status: undefined
  });
});
