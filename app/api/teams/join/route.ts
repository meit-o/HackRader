import { NextResponse } from "next/server";
import { isOpenDemo } from "@/lib/demo-access";
import { assertRepoClaimAllowed } from "@/lib/github-repo-access";
import { setEventSession } from "@/lib/event-session";
import { ensureRepoWebhook, type WebhookSetupResult } from "@/lib/github-webhook-setup";
import { guardCodeAttempts } from "@/lib/rate-limit";
import { getCurrentIdentity } from "@/lib/session";
import {
  getEventByJoinCode,
  getTeamById,
  joinTeamWithInvite,
  setTeamRepo
} from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await getCurrentIdentity();

  // 審査員は閲覧専用。画面を書き換えて送っても通さない。
  if (identity?.role === "judge") {
    return NextResponse.json(
      { error: "審査員は閲覧のみです。投稿はできません。" },
      { status: 403 }
    );
  }

  if (!isOpenDemo() && (!identity || identity.signInProvider === "google")) {
    return NextResponse.json(
      { error: "GitHubでログインしてからチームに参加してください。" },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    /** イベントの招待コード。どのハッカソンかを決める。 */
    eventCode?: string;
    /** チームの部屋番号。そのイベントの中のどのチームかを決める。 */
    joinCode?: string;
    displayName?: string;
    githubRepo?: string;
  };

  const displayName = identity?.displayName ?? body.displayName?.trim();
  const githubUsername = identity?.login;

  if (!body.joinCode?.trim() || !displayName) {
    return NextResponse.json(
      { error: "部屋番号と表示名を入力してください。" },
      { status: 400 }
    );
  }

  const guard = await guardCodeAttempts({ request, scope: "team-join", account: identity?.login });
  if (guard.blocked) return guard.blocked;

  const event = await getEventByJoinCode(body.eventCode);
  const roomCode = body.joinCode.trim().toUpperCase();
  const eventCode = body.eventCode?.trim().toUpperCase() ?? "";

  // 招待コードでイベントを特定する。将来ハッカソンを複数動かしたときに、
  // 部屋番号だけでは別イベントの部屋に入れてしまうため、ここで先に絞る。
  if (body.eventCode?.trim() && !event) {
    await guard.recordFailure();
    return NextResponse.json(
      { error: "イベント参加コードが違います。主催者から配られたコードを確認してください。" },
      { status: 403 }
    );
  }

  if (event && !eventCode) {
    return NextResponse.json(
      { error: "招待コードを入力してください。運営から配られたイベントのコードです。" },
      { status: 400 }
    );
  }

  // 2つの欄を取り違えたときは、その場で気づけるようにする。
  if (event?.join_code && roomCode === event.join_code.toUpperCase()) {
    return NextResponse.json(
      {
        error:
          "部屋番号の欄に招待コードが入っています。部屋番号は、運営から配られたチームごとのコードです。"
      },
      { status: 400 }
    );
  }

  try {
    const session = await joinTeamWithInvite({
      code: body.joinCode,
      displayName,
      githubUsername,
      expectedEventId: event?.id,
      // 招待から入るイベントでは、以前の主催者ロールを引き継がない。
      role: "participant"
    });

    // リポジトリは任意。指定があればこの場で紐づけ、Webhookも自動登録する。
    let webhook: WebhookSetupResult | null = null;
    let repoWarning: string | undefined;

    if (body.githubRepo?.trim() && session.teamId) {
      try {
        const currentTeam = await getTeamById(session.teamId);
        if (!currentTeam?.github_repo_managed) {
          await assertRepoClaimAllowed({
            githubRepo: body.githubRepo,
            accessToken: identity?.accessToken
          });
          const team = await setTeamRepo({ teamId: session.teamId, githubRepo: body.githubRepo });
          if (!team.github_repo) throw new Error("リポジトリを設定できませんでした。");
          webhook = await ensureRepoWebhook({
            accessToken: identity?.accessToken,
            scopes: identity?.scopes,
            githubRepo: team.github_repo,
            requestUrl: request.url
          });
        }
      } catch (repoError) {
        // 参加自体は成立させ、リポジトリはあとから設定してもらう。
        repoWarning = repoError instanceof Error ? repoError.message : "リポジトリを設定できませんでした。";
      }
    }

    const response = NextResponse.json({
      session: {
        ...session,
        role: "participant"
      },
      ...(repoWarning !== undefined ? { repoWarning } : { webhook })
    });
    if (identity && session.eventId) {
      await setEventSession(response, identity, { eventId: session.eventId, role: "participant" });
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
