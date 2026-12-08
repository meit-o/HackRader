import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/database", () => ({ isDatabaseConfigured: () => false }));
import { createAdminInviteCode } from "@/lib/admin-invite";
import { createJudgeInviteCode } from "@/lib/judge-invite";
import { createMentorInviteCode } from "@/lib/mentor-invite";
import { getEventSessionAccess } from "@/lib/event-session";
import {
  createEvent,
  getEventMemberRole,
  isEventAdmin,
  joinAdminByCode
} from "@/lib/store";

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "admin-invitation-test-secret");
  globalThis.hackVerseMemoryStore = undefined;
  globalThis.hackVerseMemoryStoreVersion = undefined;
});
afterEach(() => vi.unstubAllEnvs());

describe("admin invitation privileges", () => {
  it("accepts only the owner's signed admin invitation", async () => {
    const event = await createEvent({ name: "Admin security event", ownerGithubUsername: "admin-owner" });

    // 参加者用・メンター用・審査員用のコードでは運営になれない。
    for (const code of [
      event.join_code,
      createMentorInviteCode(event),
      createJudgeInviteCode(event)
    ]) {
      await expect(
        joinAdminByCode({ code, githubUsername: "co-organizer", displayName: "Co" })
      ).rejects.toThrow("運営専用");
    }

    const code = createAdminInviteCode(event);
    const session = await joinAdminByCode({
      code,
      githubUsername: "co-organizer",
      displayName: "Co Organizer"
    });
    expect(session).toMatchObject({ eventId: event.id, role: "admin" });

    // 改ざんしたコードは通らない。
    await expect(
      joinAdminByCode({
        code: code.slice(0, -1) + (code.endsWith("0") ? "1" : "0"),
        githubUsername: "forger",
        displayName: "Forged"
      })
    ).rejects.toThrow("運営専用");
  });

  it("requires a GitHub identity", async () => {
    const event = await createEvent({ name: "Admin login event", ownerGithubUsername: "admin-owner" });
    const code = createAdminInviteCode(event);
    await expect(joinAdminByCode({ code, displayName: "No login" })).rejects.toThrow(
      "GitHub"
    );
  });

  it("grants admin session access to co-organizers, not to other members", async () => {
    const event = await createEvent({ name: "Admin access event", ownerGithubUsername: "admin-owner" });
    await joinAdminByCode({
      code: createAdminInviteCode(event),
      githubUsername: "co-organizer",
      displayName: "Co Organizer"
    });

    expect(
      await getEventMemberRole({ eventId: event.id, githubUsername: "co-organizer" })
    ).toBe("admin");
    expect(await isEventAdmin({ eventId: event.id, githubUsername: "co-organizer" })).toBe(true);
    expect(await isEventAdmin({ eventId: event.id, githubUsername: "admin-owner" })).toBe(true);
    expect(await isEventAdmin({ eventId: event.id, githubUsername: "stranger" })).toBe(false);

    // セッション検証でも、共同主催者の admin ロールが通る。
    expect(
      await getEventSessionAccess("co-organizer", { eventId: event.id, role: "admin" })
    ).not.toBeNull();
    expect(
      await getEventSessionAccess("stranger", { eventId: event.id, role: "admin" })
    ).toBeNull();
  });
});
