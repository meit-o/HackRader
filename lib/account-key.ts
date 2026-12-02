import type { GitHubIdentity } from "@/lib/github-auth";

/** GitHub-first accounts keep their existing key after adding Google sign-in. */
export function getAccountKey(identity: GitHubIdentity): string | null {
  if (identity.googleLinked && identity.login.startsWith("google:")) return identity.login;
  if (Number.isSafeInteger(identity.githubId) && identity.githubId > 0) return `github:${identity.githubId}`;
  return null;
}
