import { randomUUID } from "node:crypto";
import { getDataSource } from "@/lib/database";
import type { GitHubIdentity } from "@/lib/github-auth";

type AccountRow = {
  principal_login: string;
  github_id: string | null;
  github_login: string | null;
};

export class LoginLinkConflict extends Error {}

export async function identityFromGoogle(
  profile: { subject: string; name: string },
  existingGithub?: GitHubIdentity
): Promise<GitHubIdentity> {
  const db = await getDataSource();
  const nextLogin = existingGithub?.login ?? `google:${randomUUID()}`;
  const [account]: AccountRow[] = await db.query(
    `INSERT INTO google_organizer_accounts (google_subject, principal_login, github_id, github_login)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (google_subject) DO UPDATE SET google_subject = EXCLUDED.google_subject
     RETURNING principal_login, github_id, github_login`,
    [profile.subject, nextLogin, existingGithub?.githubId ?? null, existingGithub?.githubLogin ?? existingGithub?.login ?? null]
  ).catch((error: { code?: string }) => {
    if (error.code === "23505") throw new LoginLinkConflict();
    throw error;
  });
  if (existingGithub) {
    if (account.principal_login !== existingGithub.login || Number(account.github_id) !== existingGithub.githubId) {
      throw new LoginLinkConflict();
    }
    return { ...existingGithub, googleLinked: true };
  }
  return {
    githubId: Number(account.github_id ?? 0),
    login: account.principal_login,
    githubLogin: account.github_login ?? undefined,
    displayName: profile.name,
    avatarUrl: null,
    role: "participant",
    issuedAt: Math.floor(Date.now() / 1000),
    googleLinked: true,
    signInProvider: "google"
  };
}

/** An explicit link can attach an unused GitHub account to an existing Google-first account. */
export async function linkGitHubToGoogle(previous: GitHubIdentity, github: GitHubIdentity) {
  const db = await getDataSource();
  const [account]: AccountRow[] = await db.query(
    `UPDATE google_organizer_accounts SET github_id = $2, github_login = $3
     WHERE principal_login = $1 AND github_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM users WHERE lower(github_username) = lower($3))
       AND NOT EXISTS (SELECT 1 FROM events WHERE lower(owner_github_username) = lower($3))
     RETURNING principal_login, github_id, github_login`,
    [previous.login, github.githubId, github.login]
  ).catch((error: { code?: string }) => {
    if (error.code === "23505") throw new LoginLinkConflict();
    throw error;
  });
  if (!account) throw new LoginLinkConflict();
  return {
    ...github,
    login: account.principal_login,
    githubLogin: github.login,
    googleLinked: true,
    role: previous.role,
    eventId: previous.eventId
  };
}

export async function applyGitHubAccountLink(github: GitHubIdentity): Promise<GitHubIdentity> {
  const db = await getDataSource();
  const [account]: AccountRow[] = await db.query(
    "SELECT principal_login FROM google_organizer_accounts WHERE github_id = $1",
    [github.githubId]
  );
  return account ? { ...github, login: account.principal_login, githubLogin: github.login, googleLinked: true } : github;
}
