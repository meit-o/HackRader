import { createHmac, timingSafeEqual } from "node:crypto";
import { usesDemoMentorInvites } from "@/lib/mentor-invite";
import type { HackEvent } from "@/lib/types";

/**
 * 審査員専用の署名付き招待コード。
 *
 * 以前はイベント共通コードやチームの部屋番号でも審査員になれたため、
 * 参加者用のコードを知っているだけで全チームの状況を閲覧できた。
 * メンター招待と同じく、主催者だけが取得できる署名付きコードに限定する。
 */
function inviteSecret() {
  return process.env.AUTH_SECRET || process.env.GITHUB_CLIENT_SECRET;
}

/** 認証設定のないローカルデモだけ、イベント共通コードで代用する。 */
export function usesDemoJudgeInvites() {
  return usesDemoMentorInvites();
}

export function createJudgeInviteCode(event: Pick<HackEvent, "id" | "join_code">): string {
  if (usesDemoJudgeInvites()) return event.join_code;
  const secret = inviteSecret();
  if (!secret) throw new Error("審査員招待の認証設定が必要です。");
  const signature = createHmac("sha256", secret)
    .update(`judge:${event.id}:${event.join_code}`).digest("hex");
  return `JUDGE-${event.id}.${signature}`.toUpperCase();
}

export function judgeInviteEventId(code: string): string | null {
  const match = /^JUDGE-([0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12})\.[0-9A-F]{64}$/i.exec(code.trim());
  return match?.[1].toLowerCase() ?? null;
}

export function verifyJudgeInvite(code: string, event: Pick<HackEvent, "id" | "join_code">): boolean {
  const expected = Buffer.from(createJudgeInviteCode(event));
  const actual = Buffer.from(code.trim().toUpperCase());
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
