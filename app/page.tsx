import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createAdminInviteCode } from "@/lib/admin-invite";
import { createJudgeInviteCode } from "@/lib/judge-invite";
import { createMentorInviteCode } from "@/lib/mentor-invite";
import { OnboardingClient } from "@/components/onboarding-client";
import { PublicEntry } from "@/components/public-entry";
import { getGitHubAppInstallUrl, isOrganizationRepositoryCreationConfigured } from "@/lib/github-organization";
import { getAuthStatus } from "@/lib/session";
import { hasEntryIntent } from "@/lib/entry-routing";
import { isGoogleAuthConfigured } from "@/lib/google-config";
import {
  getEvent,
  getEventsJoinedBy,
  getEventsOwnedBy,
  getHackVerseState,
  getTeamInvites
} from "@/lib/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "https://www.hackradar.dev/" }
};

export default async function Page({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ isConfigured, identity }, params] = await Promise.all([getAuthStatus(), searchParams]);
  const googleConfigured = isGoogleAuthConfigured();
  if (!hasEntryIntent(params)) {
    if (identity?.eventId) redirect("/dashboard");
    if (!identity) return <PublicEntry googleConfigured={googleConfigured} />;
    if (identity.signInProvider === "google") redirect("/?role=admin");
  }

  const [invites, state, hackEvent, ownedEvents, joinedEvents] = await Promise.all([
    // チームの部屋番号は運営だけが一覧で確認できるようにする。
    identity?.role === "admin" && identity.eventId ? getTeamInvites(identity.eventId) : Promise.resolve([]),
    identity?.eventId || !isConfigured ? getHackVerseState(identity?.eventId) : Promise.resolve({ teams: [], members: [] }),
    identity?.eventId || !isConfigured ? getEvent(identity?.eventId) : Promise.resolve(null),
    getEventsOwnedBy(identity?.login),
    getEventsJoinedBy(identity?.login)
  ]);

  return (
    <OnboardingClient
      key={`${identity?.login ?? "guest"}:${identity?.eventId ?? "none"}:${identity?.role ?? "none"}`}
      initialInvites={invites}
      initialEvent={hackEvent && identity?.role === "admin"
        ? {
            ...hackEvent,
            mentor_invite_code: createMentorInviteCode(hackEvent),
            judge_invite_code: createJudgeInviteCode(hackEvent),
            // 運営招待は発行権限そのものなので、主催者本人にだけ渡す。
            ...(identity?.login &&
            hackEvent.owner_github_username.toLowerCase() === identity.login.toLowerCase()
              ? { admin_invite_code: createAdminInviteCode(hackEvent) }
              : {})
          }
        : hackEvent}
      initialTeams={state.teams}
      // 所属の直しは運営だけの操作なので、他の役割には渡さない。
      initialMembers={identity?.role === "admin" ? state.members : []}
      ownedEvents={ownedEvents}
      joinedEvents={joinedEvents}
      authConfigured={isConfigured}
      googleConfigured={googleConfigured}
      organizationRepository={identity?.role === "admin"
        ? { configured: isOrganizationRepositoryCreationConfigured(), installUrl: getGitHubAppInstallUrl() }
        : null}
      viewer={
        identity
          ? {
              login: identity.login,
              displayName: identity.displayName,
              avatarUrl: identity.avatarUrl,
              role: identity.role,
              githubLogin: identity.githubLogin ?? (identity.githubId > 0 ? identity.login : undefined),
              googleLinked: identity.googleLinked,
              signInProvider: identity.signInProvider
            }
          : null
      }
    />
  );
}
