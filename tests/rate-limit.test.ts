import { beforeEach, expect, it, vi } from "vitest";
import { guardCodeAttempts, resetRateLimitsForTests } from "@/lib/rate-limit";

function request(ip: string) {
  return new Request("http://localhost/api/judges/join", {
    method: "POST",
    headers: { "x-real-ip": ip }
  });
}

beforeEach(() => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  resetRateLimitsForTests();
});

it("blocks an address after repeated wrong codes and leaves others alone", async () => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const guard = await guardCodeAttempts({ request: request("203.0.113.9"), scope: "judge-join" });
    expect(guard.blocked).toBeNull();
    await guard.recordFailure();
  }

  const blocked = await guardCodeAttempts({ request: request("203.0.113.9"), scope: "judge-join" });
  expect(blocked.blocked?.status).toBe(429);
  expect(Number(blocked.blocked?.headers.get("retry-after"))).toBeGreaterThan(0);

  expect((await guardCodeAttempts({ request: request("203.0.113.10"), scope: "judge-join" })).blocked).toBeNull();
  expect((await guardCodeAttempts({ request: request("203.0.113.9"), scope: "team-join" })).blocked).toBeNull();
});

it("does not count successful joins, so a whole venue behind one address can join", async () => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const guard = await guardCodeAttempts({ request: request("198.51.100.7"), scope: "team-join" });
    expect(guard.blocked).toBeNull();
  }
});

it("limits a signed-in account even when it rotates addresses", async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const guard = await guardCodeAttempts({
      request: request(`192.0.2.${attempt + 1}`), scope: "team-join", account: "Guesser"
    });
    await guard.recordFailure();
  }
  const blocked = await guardCodeAttempts({
    request: request("192.0.2.200"), scope: "team-join", account: "guesser"
  });
  expect(blocked.blocked?.status).toBe(429);
});
