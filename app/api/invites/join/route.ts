import { NextResponse } from "next/server";
import { isOpenDemo } from "@/lib/demo-access";
import { setEventSession } from "@/lib/event-session";
import { guardCodeAttempts } from "@/lib/rate-limit";
import { getCurrentIdentity } from "@/lib/session";
import { joinTeamWithInvite } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await getCurrentIdentity();
  const authRequired = !isOpenDemo();

  if (authRequired && (!identity || identity.signInProvider === "google")) {
    return NextResponse.json(
      { error: "GitHubでログインしてから参加してください。" },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    code?: string;
    displayName?: string;
    githubUsername?: string;
  };

  if (!body.code) {
    return NextResponse.json({ error: "招待コードを入力してください。" }, { status: 400 });
  }

  // ログインしていれば、表示名とGitHubユーザー名はクライアントの申告ではなく
  // cookieの本人情報を使う。OAuth未設定のローカルデモのみ手入力を許す。
  const displayName = identity?.displayName ?? body.displayName?.trim();
  const githubUsername = identity?.login ?? body.githubUsername?.trim();

  if (!displayName) {
    return NextResponse.json({ error: "表示名を入力してください。" }, { status: 400 });
  }

  const guard = await guardCodeAttempts({ request, scope: "invite-join", account: identity?.login });
  if (guard.blocked) return guard.blocked;

  try {
    const session = await joinTeamWithInvite({
      code: body.code,
      displayName,
      githubUsername,
      // 招待リンクでの参加は、以前の主催者ロールを引き継がない。
      role: "participant"
    });

    const response = NextResponse.json({
      session: {
        ...session,
        role: "participant"
      }
    });
    if (identity && session.eventId) {
      await setEventSession(response, identity, { role: "participant", eventId: session.eventId });
    }
    return response;
  } catch (error) {
    await guard.recordFailure();
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "チームに参加できませんでした。" },
      { status: 400 }
    );
  }
}
