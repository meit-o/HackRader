import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { assertRepoClaimAllowed } from "@/lib/github-repo-access";

function github(body: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

beforeEach(() => {
  vi.stubEnv("GITHUB_CLIENT_ID", "client");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "secret");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("lets a participant register a repository they can push to", async () => {
  const fetchMock = github({ private: true, permissions: { push: true } });
  vi.stubGlobal("fetch", fetchMock);
  await expect(assertRepoClaimAllowed({ githubRepo: "me/app", accessToken: "token" })).resolves.toBeUndefined();
  expect(fetchMock).toHaveBeenCalledWith(
    "https://api.github.com/repos/me/app",
    expect.objectContaining({ headers: expect.objectContaining({ authorization: "Bearer token" }) })
  );
});

it("rejects someone else's public repository for a participant", async () => {
  vi.stubGlobal("fetch", github({ private: false, permissions: { push: false, pull: true } }));
  await expect(assertRepoClaimAllowed({ githubRepo: "victim/app", accessToken: "token" }))
    .rejects.toThrow("書き込み権限");
});

it("rejects a repository the account cannot see", async () => {
  vi.stubGlobal("fetch", github({ message: "Not Found" }, 404));
  await expect(assertRepoClaimAllowed({ githubRepo: "victim/secret", accessToken: "token", isEventAdmin: true }))
    .rejects.toThrow("確認できませんでした");
});

it("lets an organizer set a public repository but not a private one without write access", async () => {
  vi.stubGlobal("fetch", github({ private: false, permissions: { push: false } }));
  await expect(assertRepoClaimAllowed({ githubRepo: "team/public", isEventAdmin: true })).resolves.toBeUndefined();
  vi.stubGlobal("fetch", github({ private: true, permissions: { push: false } }));
  await expect(assertRepoClaimAllowed({ githubRepo: "team/private", accessToken: "token", isEventAdmin: true }))
    .rejects.toThrow("書き込み権限");
});

it("fails closed when GitHub cannot be reached", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
  await expect(assertRepoClaimAllowed({ githubRepo: "me/app", accessToken: "token" }))
    .rejects.toThrow("GitHubに接続できず");
});

it("skips the check only in the unauthenticated local demo", async () => {
  vi.stubEnv("GITHUB_CLIENT_ID", "");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "");
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  await assertRepoClaimAllowed({ githubRepo: "anyone/anything" });
  expect(fetchMock).not.toHaveBeenCalled();
});
