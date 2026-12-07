import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { setEventSession } from "@/lib/event-session";
import { guardCodeAttempts } from "@/lib/rate-limit";
import { getCurrentIdentity } from "@/lib/session";
import {
  getEvent,
  getEventIdForJudgeInvite,
  getEventsJoinedBy,
  isEventOwner,
  syncDirectMessageProfile
} from "@/lib/store";

export const dynamic = "force-dynamic";

const MAX_DISPLAY_NAME_LENGTH = 60;

/**
 * 審査員専用の署名付き招待コードからイベントを確定し、閲覧セッションを発行する。
 *
 * 審査員はGitHubアカウントを持たないことがあるのでログインは必須にしない。
 * その代わり、主催者だけが取得できる署名付きコードを唯一の関門にする。
 * 参加者用のイベントコードやチームの部屋番号では入れない。
 */
export async function POST(request: Request) {
  const identity = await getCurrentIdentity();
  const body = (await request.json().catch(() => ({}))) as {
    code?: string;
    displayName?: string;
  };
  const code = typeof body.code === "string" ? body.code.trim() : "";
  // ログイン済みなら表示名は本人情報で固定する。自己申告の名前で他人を名乗らせない。
  const displayName = (
    identity?.displayName ||
    (typeof body.displayName === "string" ? body.displayName.trim() : "")
  ).slice(0, MAX_DISPLAY_NAME_LENGTH);
  if (!displayName || !code) {
    return NextResponse.json({ error: "招待コードと名前を入力してください。" }, { status: 400 });
  }

  const guard = await guardCodeAttempts({
    request,
    scope: "judge-join",
    account: identity?.login
  });
  if (guard.blocked) return guard.blocked;

  try {
    const eventId = await getEventIdForJudgeInvite(code);
    if (!eventId) {
      await guard.recordFailure();
      return NextResponse.json(
        { error: "招待コードが違います。運営から審査員専用の招待URLを受け取ってください。" },
        { status: 403 }
      );
    }
    const event = await getEvent(eventId);
    if (!event) return NextResponse.json({ error: "イベントが見つかりません。" }, { status: 404 });

    const login = identity?.login ?? `judge-${randomUUID().slice(0, 8)}`;
    const existingEvent = identity
      ? (await getEventsJoinedBy(login)).find((joined) => joined.id === eventId)
      : undefined;
    const existingRole = existingEvent?.role;
    const owner = identity
      ? await isEventOwner({ eventId, githubUsername: login })
      : false;
    // 同じイベントの既存参加者・主催者は、その権限を失わせない。
    const role = owner ? "admin" : existingRole ?? "judge";
    if (!existingRole && !owner) {
      await syncDirectMessageProfile({
        eventId,
        githubUsername: login,
        displayName,
        avatarUrl: identity?.avatarUrl ?? null,
        role: "judge"
      });
    }

    const response = NextResponse.json({
      session: {
        role,
        displayName,
        githubUsername: login,
        eventId,
        eventName: event.name,
        teamId: role === "participant" ? existingEvent?.teamId : undefined,
        teamName: role === "participant" ? existingEvent?.teamName : undefined
      }
    });
    await setEventSession(response, {
      ...identity,
      githubId: identity?.githubId ?? 0,
      login,
      displayName,
      avatarUrl: identity?.avatarUrl ?? null,
      role,
      issuedAt: Math.floor(Date.now() / 1000),
      accessToken: identity?.accessToken,
      scopes: identity?.scopes
    }, { role, eventId });
    return response;
  } catch (error) {
    console.error("[judge-join] failed", error);
    return NextResponse.json(
      { error: "審査員として参加できませんでした。時間をおいてもう一度お試しください。" },
      { status: 503 }
    );
  }
}
