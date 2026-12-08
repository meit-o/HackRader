import { createHmac, timingSafeEqual } from "node:crypto";
import { usesDemoMentorInvites } from "@/lib/mentor-invite";
import type { HackEvent } from "@/lib/types";

/**
 * 運営（共同主催者）専用の署名付き招待コード。
 *
 * イベント共通コードやメンター・審査員コードで運営にはなれないよう、
 * メンター・審査員と同じく主催者だけが取得できる署名付きコードに限定する。
 * 発行できるのは主催者本人のみ。招待された人は GitHub ログイン必須で、
 * イベント削除と運営招待の発行以外の運営操作ができるようになる。
 */
function inviteSecret() {
  return process.env.AUTH_SECRET || process.env.GITHUB_CLIENT_SECRET;
}

/** 認証設定のないローカルデモだけ、イベント共通コードで代用する。 */
export function usesDemoAdminInvites() {
  return usesDemoMentorInvites();
}

export function createAdminInviteCode(event: Pick<HackEvent, "id" | "join_code">): string {
  if (usesDemoAdminInvites()) return event.join_code;
  const secret = inviteSecret();
  if (!secret) throw new Error("運営招待の認証設定が必要です。");
  const signature = createHmac("sha256", secret)
    .update(`admin:${event.id}:${event.join_code}`).digest("hex");
  return `ADMIN-${event.id}.${signature}`.toUpperCase();
}

export function adminInviteEventId(code: string): string | null {
  const match = /^ADMIN-([0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12})\.[0-9A-F]{64}$/i.exec(code);
  return match?.[1].toLowerCase() ?? null;
}

export function verifyAdminInvite(code: string, event: Pick<HackEvent, "id" | "join_code">): boolean {
  const expected = Buffer.from(createAdminInviteCode(event));
  const actual = Buffer.from(code.trim().toUpperCase());
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
