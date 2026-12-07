import { isGitHubAuthConfigured } from "@/lib/github-auth";
import { normalizeGitHubRepo } from "@/lib/github-repo";

/**
 * チームへ登録しようとしているリポジトリを、本人が実際に触れるか確かめる。
 *
 * 以前は名前を知っているだけで他人のリポジトリを登録でき、そのリポジトリの
 * Webhookが届くたびに得点と活動記録が自分のチームにも入った。
 *
 * - 参加者: push 以上の権限が必要。
 * - 主催者: 自分のイベントのチームを代わりに設定することがあるので、
 *   公開リポジトリなら権限が無くても許す。非公開は push 以上が必要。
 */
export class RepoAccessError extends Error {}

type RepoPayload = {
  private?: boolean;
  permissions?: { admin?: boolean; maintain?: boolean; push?: boolean };
};

export async function assertRepoClaimAllowed(input: {
  githubRepo: string;
  accessToken?: string;
  isEventAdmin?: boolean;
}): Promise<void> {
  // OAuth未設定のローカルデモでは本人のGitHub権限を確かめる手段がない。
  if (!isGitHubAuthConfigured()) return;

  const repo = normalizeGitHubRepo(input.githubRepo);
  let response: Response;
  try {
    response = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": "HackRadar",
        "x-github-api-version": "2022-11-28",
        ...(input.accessToken ? { authorization: `Bearer ${input.accessToken}` } : {})
      },
      cache: "no-store"
    });
  } catch {
    throw new RepoAccessError(
      "GitHubに接続できず、リポジトリの権限を確認できませんでした。時間をおいてもう一度お試しください。"
    );
  }

  if (!response.ok) {
    throw new RepoAccessError(
      "このリポジトリを確認できませんでした。名前が正しいか確かめ、非公開リポジトリの場合は「プライベートも表示する」でGitHubと連携し直してください。"
    );
  }

  const payload = (await response.json().catch(() => ({}))) as RepoPayload;
  const canWrite = Boolean(
    payload.permissions?.push || payload.permissions?.maintain || payload.permissions?.admin
  );
  if (canWrite) return;
  if (input.isEventAdmin && payload.private === false) return;

  throw new RepoAccessError(
    "このリポジトリへの書き込み権限がありません。自分やチームメンバーがpushできるリポジトリを登録してください。"
  );
}
