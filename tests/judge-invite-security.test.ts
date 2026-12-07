import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJudgeInviteCode } from "@/lib/judge-invite";
import { createMentorInviteCode } from "@/lib/mentor-invite";
import { createEvent, createTeamInvite, getEventIdForJudgeInvite } from "@/lib/store";

beforeEach(() => vi.stubEnv("AUTH_SECRET", "judge-invitation-test-secret"));
afterEach(() => vi.unstubAllEnvs());

describe("judge invitation privileges", () => {
  it("rejects participant, team and mentor codes and accepts only the signed judge invitation", async () => {
    const event = await createEvent({ name: "Judge security event", ownerGithubUsername: "judge-owner" });
    const other = await createEvent({ name: "Other judge event", ownerGithubUsername: "other-owner" });
    const room = await createTeamInvite({
      teamName: "Judge security team", eventId: event.id, githubRepo: "owner/judge-security", invitedBy: "Owner"
    });

    for (const code of [event.join_code, room.code, createMentorInviteCode(event), "%", ""]) {
      expect(await getEventIdForJudgeInvite(code)).toBeUndefined();
    }

    const code = createJudgeInviteCode(event);
    expect(await getEventIdForJudgeInvite(code)).toBe(event.id);
    expect(await getEventIdForJudgeInvite(code.toLowerCase())).toBe(event.id);

    const forged = code.slice(0, -1) + (code.endsWith("0") ? "1" : "0");
    expect(await getEventIdForJudgeInvite(forged)).toBeUndefined();

    // 別イベントの署名を、このイベントのIDへ付け替えても通らない。
    const swapped = `JUDGE-${event.id}.${createJudgeInviteCode(other).split(".")[1]}`.toUpperCase();
    expect(await getEventIdForJudgeInvite(swapped)).toBeUndefined();
  });

  it("issues team room codes that cannot be enumerated", async () => {
    const event = await createEvent({ name: "Room code event", ownerGithubUsername: "room-owner" });
    const codes = await Promise.all(
      ["Alpha", "Beta", "Gamma"].map((teamName) =>
        createTeamInvite({ teamName, eventId: event.id, githubRepo: `owner/${teamName}`, invitedBy: "Owner" })
      )
    );
    for (const { code } of codes) {
      expect(code).toMatch(/^[A-Z0-9]{1,4}-[A-HJ-NP-Z2-9]{10}$/);
    }
  });
});
