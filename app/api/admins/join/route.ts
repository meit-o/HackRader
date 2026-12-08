import { NextResponse } from "next/server";
import { setEventSession } from "@/lib/event-session";
import { guardCodeAttempts } from "@/lib/rate-limit";
import { getCurrentIdentity } from "@/lib/session";
import { joinAdminByCode } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * 運営専用の署名付き招待コードで、共同主催者としてイベントに参加する。
 *
 * 運営権限は GitHub アカウントに紐づくため、メンター・審査員と違って
 * GitHub ログインを必須にする。Google ログインだけの人は対象外。
 * 招待コードは主催者本人だけが発行できる。
 */
export async function POST(request: Request) {
  const identity = await getCurrentIdentity();
  if (!identity || identity.signInProvider === "google") {
    return NextResponse.json(
      { error: "GitHubでログインしてから参加してください。" },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as { code?: string };
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!code) {
    return NextResponse.json({ error: "招待コードを入力してください。" }, { status: 400 });
  }

  const guard = await guardCodeAttempts({
    request,
    scope: "admin-join",
    account: identity.login
  });
  if (guard.blocked) return guard.blocked;

  try {
    const session = await joinAdminByCode({
      code,
      githubUsername: identity.login,
      displayName: identity.displayName,
      avatarUrl: identity.avatarUrl
    });

    const response = NextResponse.json({ session });
    if (session.eventId) {
      await setEventSession(response, identity, { role: "admin", eventId: session.eventId });
    }
    return response;
  } catch (error) {
    await guard.recordFailure();
    console.error("[admin-join] failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "運営として参加できませんでした。時間をおいてもう一度お試しください。"
      },
      { status: 400 }
    );
  }
}
