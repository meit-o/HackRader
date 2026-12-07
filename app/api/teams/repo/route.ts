import { NextResponse } from "next/server";
import { isOpenDemo } from "@/lib/demo-access";
import { assertRepoClaimAllowed } from "@/lib/github-repo-access";
import { ensureRepoWebhook } from "@/lib/github-webhook-setup";
import { getCurrentIdentity } from "@/lib/session";
import { getTeamById, isEventOwner, isTeamMember, setTeamRepo } from "@/lib/store";

export const dynamic = "force-dynamic";

/** チームにGitHubリポジトリを紐づける。参加後にいつでも変更できる。 */
export async function POST(request: Request) {
  const identity = await getCurrentIdentity();

  // 審査員は閲覧専用。画面を書き換えて送っても通さない。
  if (identity?.role === "judge") {
    return NextResponse.json(
      { error: "審査員は閲覧のみです。投稿はできません。" },
      { status: 403 }
    );
  }

  if (!isOpenDemo() && !identity) {
    return NextResponse.json(
      { error: "GitHubでログインしてください。" },
      { status: 401 }
    );
  }
  if (!isOpenDemo() && identity && !identity.eventId) {
    return NextResponse.json({ error: "イベントを選択してください。" }, { status: 400 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    teamId?: string;
    githubRepo?: string;
  };

  if (!body.teamId || !body.githubRepo) {
    return NextResponse.json(
      { error: "チームとリポジトリを指定してください。" },
      { status: 400 }
    );
  }

  if (identity) {
    try {
      const team = await getTeamById(body.teamId);
      if (!team || team.event_id !== identity.eventId) {
        return NextResponse.json(
          { error: "現在開いているイベントのチームだけ設定できます。" },
          { status: 403 }
        );
      }

      const mayEdit =
        (identity.role === "participant" &&
          (await isTeamMember({ githubUsername: identity.login, teamId: body.teamId }))) ||
        (identity.role === "admin" &&
          (await isEventOwner({
            eventId: identity.eventId,
            githubUsername: identity.login
          })));
      if (!mayEdit) {
        return NextResponse.json(
          { error: "自分が所属しているチームのリポジトリだけ設定できます。" },
          { status: 403 }
        );
      }
    } catch {
      return NextResponse.json(
        { error: "チーム所属を確認できませんでした。" },
        { status: 403 }
      );
    }
  }

  try {
    // 名前を知っているだけの他人のリポジトリを登録させない。
    await assertRepoClaimAllowed({
      githubRepo: body.githubRepo,
      accessToken: identity?.accessToken,
      isEventAdmin: identity?.role === "admin"
    });
    const team = await setTeamRepo({
      teamId: body.teamId,
      githubRepo: body.githubRepo,
      allowManaged: identity?.role === "admin"
    });
    if (!team.github_repo) {
      throw new Error("リポジトリを設定できませんでした。");
    }

    // 参加者に手作業でWebhookを張らせないため、ここで自動登録する。
    // 失敗してもリポジトリ設定は成功のままにして、理由だけ返す。
    const webhook = await ensureRepoWebhook({
      accessToken: identity?.accessToken,
      scopes: identity?.scopes,
      githubRepo: team.github_repo,
      requestUrl: request.url
    });

    return NextResponse.json({ team, webhook });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "リポジトリを設定できませんでした。"
      },
      { status: 400 }
    );
  }
}
