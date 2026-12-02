import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GOOGLE_FLOW_COOKIE, readGoogleFlow, readGoogleProfile, startGoogleFlow } from "@/lib/google-oauth";

const mocks = vi.hoisted(() => ({ token: vi.fn(), verify: vi.fn() }));
vi.mock("google-auth-library", () => ({
  CodeChallengeMethod: { S256: "S256" },
  OAuth2Client: class {
    generateCodeVerifierAsync() { return { codeVerifier: "verifier", codeChallenge: "challenge" }; }
    generateAuthUrl(opts: Record<string, string>) {
      return "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams(opts);
    }
    getToken = mocks.token;
    verifyIdToken = mocks.verify;
  }
}));

const request = new Request("http://localhost:3000/api/auth/google");

beforeEach(() => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-client");
  mocks.token.mockReset().mockResolvedValue({ tokens: { id_token: "google-id-token" } });
  mocks.verify.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

it("starts an OpenID request with state, nonce and S256 PKCE", async () => {
  const { flow, url } = await startGoogleFlow(request, "/?role=admin");
  expect(GOOGLE_FLOW_COOKIE).toBeTruthy();
  expect(url.searchParams.get("state")).toBe(flow.state);
  expect(url.searchParams.get("nonce")).toBe(flow.nonce);
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.get("code_challenge")).toBe("challenge");
  expect(url.searchParams.get("scope")).not.toContain("email");
  expect(readGoogleFlow(JSON.stringify(flow))).toEqual(flow);
  expect(readGoogleFlow("{}")).toBeNull();
});

it("uses the verified subject only when the ID token nonce matches", async () => {
  const { flow } = await startGoogleFlow(request, "/");
  mocks.verify.mockResolvedValue({ getPayload: () => ({ nonce: flow.nonce, sub: "subject", name: "Ana" }) });
  expect(await readGoogleProfile(request, "code", flow)).toEqual({ subject: "subject", name: "Ana" });
  expect(mocks.token).toHaveBeenCalledWith({ code: "code", codeVerifier: flow.verifier });
  expect(mocks.verify).toHaveBeenCalledWith({ idToken: "google-id-token", audience: "test-client" });
  mocks.verify.mockResolvedValue({ getPayload: () => ({ sub: "subject", nonce: "old-nonce" }) });
  await expect(readGoogleProfile(request, "code", flow)).rejects.toThrow("Invalid Google identity");
});
