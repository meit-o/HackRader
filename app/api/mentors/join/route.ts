import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { setEventSession } from "@/lib/event-session";
import { setSessionCookie } from "@/lib/session-cookie";
import { guardCodeAttempts } from "@/lib/rate-limit";
import { getCurrentIdentity } from "@/lib/session";
import { joinMentorByCode } from "@/lib/store";
import { getMentorJoinErrorMessage } from "@/lib/mentor-errors";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await getCurrentIdentity();

  // メンターはリポジトリを持たないので、GitHubログインを必須にしない。
  // 招待コードを知っていることが唯一の関門になる。

  const body = (await request.json().catch(() => ({}))) as {
    code?: string;
    displayName?: string;
    specialty?: string;
  };

  // ログイン済みなら表示名は本人情報で固定する。自己申告の名前で他人を名乗らせない。
  const displayName = (identity?.displayName || body.displayName?.trim() || "").slice(0, 60);
  const specialty = body.specialty?.trim().slice(0, 120);

  if (!displayName || !specialty || !body.code?.trim()) {
    return NextResponse.json(
      { error: "招待コード、名前、得意なことを入力してください。" },
      { status: 400 }
    );
  }

  const guard = await guardCodeAttempts({ request, scope: "mentor-join", account: identity?.login });
  if (guard.blocked) return guard.blocked;

  try {
    const session = await joinMentorByCode({
      code: body.code,
      displayName,
      specialty,
      githubUsername: identity?.login,
      role: identity?.role
    });

    const response = NextResponse.json({ session });

    if (identity && session.eventId) {
      await setEventSession(response, identity, { role: session.role, eventId: session.eventId });
    } else if (!identity) {
      setSessionCookie(response, {
        githubId: 0,
        login: session.githubUsername ?? `mentor-${randomUUID().slice(0, 8)}`,
        displayName,
        avatarUrl: null,
        role: "mentor",
        eventId: session.eventId,
        issuedAt: Math.floor(Date.now() / 1000)
      });
    }

    return response;
  } catch (error) {
    await guard.recordFailure();
    console.error("[mentor-join] failed", error);
    return NextResponse.json(
      { error: getMentorJoinErrorMessage(error) },
      { status: 400 }
    );
  }
}
