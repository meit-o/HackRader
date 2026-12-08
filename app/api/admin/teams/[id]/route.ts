import { NextResponse } from "next/server";
import { isOpenDemo } from "@/lib/demo-access";
import { assertRepoClaimAllowed } from "@/lib/github-repo-access";
import { normalizeGitHubRepo } from "@/lib/github-repo";
import { getCurrentIdentity } from "@/lib/session";
import { getActiveEventAdmin } from "@/lib/event-access";
import { deleteTeam, getTeamById, moveTeamMember, removeTeamMember, updateTeam } from "@/lib/store";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const identity = await getCurrentIdentity();

  if (isOpenDemo()) return null;
  if (!identity) {
    return NextResponse.json({ error: "GitHubでログインしてください。" }, { status: 401 });
  }
  if (identity.role !== "admin") {
    return NextResponse.json({ error: "この操作は運営のみです。" }, { status: 403 });
  }
  return null;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const denied = await requireAdmin();
  if (denied) return denied;
  const access = await getActiveEventAdmin();
  const team = await getTeamById(id);
  if (!access || !team || team.event_id !== access.event.id) {
    return NextResponse.json({ error: "このイベントのチームではありません。" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    githubRepo?: string | null;
    /** メンバーの操作。部屋番号を間違えて入った人を直すために使う。 */
    removeMember?: string;
    moveMember?: { githubUsername: string; toTeamId: string };
  };

  try {
    if (body.removeMember) {
      await removeTeamMember({
        teamId: id,
        githubUsername: body.removeMember
      });
      return NextResponse.json({ ok: true });
    }

    if (body.moveMember) {
      const destination = await getTeamById(body.moveMember.toTeamId);
      if (!destination || destination.event_id !== access.event.id) {
        return NextResponse.json({ error: "移動先のチームが違います。" }, { status: 400 });
      }
      await moveTeamMember({
        githubUsername: body.moveMember.githubUsername,
        fromTeamId: id,
        toTeamId: body.moveMember.toTeamId
      });
      return NextResponse.json({ ok: true });
    }

    // リポジトリを変えるときだけ権限を確かめる。名前だけの変更では再確認しない。
    const nextRepo = body.githubRepo?.trim() ? normalizeGitHubRepo(body.githubRepo) : null;
    if (nextRepo && nextRepo.toLowerCase() !== (team.github_repo ?? "").toLowerCase()) {
      await assertRepoClaimAllowed({
        githubRepo: nextRepo,
        accessToken: access.identity.accessToken,
        isEventAdmin: true
      });
    }
    const updated = await updateTeam({
      teamId: id,
      name: body.name ?? "",
      githubRepo: body.githubRepo
    });
    return NextResponse.json({ team: updated });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "チームを更新できませんでした。" },
      { status: 400 }
    );
  }
}

/** チームを削除する。所属・部屋番号・活動履歴も一緒に消える。 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const denied = await requireAdmin();
  if (denied) return denied;
  const access = await getActiveEventAdmin();
  const team = await getTeamById(id);
  if (!access || !team || team.event_id !== access.event.id) {
    return NextResponse.json({ error: "このイベントのチームではありません。" }, { status: 403 });
  }

  try {
    await deleteTeam(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "チームを削除できませんでした。" },
      { status: 400 }
    );
  }
}
