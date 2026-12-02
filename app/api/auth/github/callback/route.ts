import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  RETURN_TO_COOKIE,
  GITHUB_LINK_COOKIE,
  SESSION_COOKIE,
  STATE_COOKIE,
  exchangeCodeForToken,
  fetchGitHubUser,
  getCallbackUrl,
  isGitHubAuthConfigured,
  parseIdentity
} from "@/lib/github-auth";
import { applyGitHubAccountLink, linkGitHubToGoogle, LoginLinkConflict } from "@/lib/google-accounts";
import { isGoogleAuthConfigured } from "@/lib/google-config";
import { finishLogin } from "@/lib/oauth-session";

export const dynamic = "force-dynamic";

function redirectWithError(origin: string, reason: string) {
  const url = new URL("/", origin);
  url.searchParams.set("auth_error", reason);
  const response = NextResponse.redirect(url);
  for (const cookie of [STATE_COOKIE, RETURN_TO_COOKIE, GITHUB_LINK_COOKIE]) response.cookies.delete(cookie);
  return response;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;

  if (!isGitHubAuthConfigured()) {
    return redirectWithError(origin, "not_configured");
  }

  if (requestUrl.searchParams.get("error")) {
    return redirectWithError(origin, "denied");
  }

  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(STATE_COOKIE)?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectWithError(origin, "state_mismatch");
  }

  const previous = parseIdentity(cookieStore.get(SESSION_COOKIE)?.value);
  const linkTo = cookieStore.get(GITHUB_LINK_COOKIE)?.value;
  if (linkTo && (!isGoogleAuthConfigured() || previous?.signInProvider !== "google" || previous.login !== linkTo)) {
    return redirectWithError(origin, "link_invalid");
  }

  try {
    const { accessToken, scopes } = await exchangeCodeForToken({
      code,
      callbackUrl: getCallbackUrl(request)
    });
    const github = await fetchGitHubUser(accessToken, scopes);
    let identity = process.env.DATABASE_URL ? await applyGitHubAccountLink(github) : github;
    if (linkTo && previous) {
      if (previous.githubId === 0) identity = await linkGitHubToGoogle(previous, github);
      else {
        if (previous.githubId !== github.githubId || previous.login !== identity.login || !identity.googleLinked) {
          throw new LoginLinkConflict();
        }
        identity = { ...identity, role: previous.role, eventId: previous.eventId };
      }
    }
    const response = await finishLogin(origin, cookieStore.get(RETURN_TO_COOKIE)?.value, identity, previous);
    for (const cookie of [STATE_COOKIE, RETURN_TO_COOKIE, GITHUB_LINK_COOKIE]) response.cookies.delete(cookie);

    return response;
  } catch (error) {
    return redirectWithError(origin, error instanceof LoginLinkConflict ? "link_conflict" : "exchange_failed");
  }
}
