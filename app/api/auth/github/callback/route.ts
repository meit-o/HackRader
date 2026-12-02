import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  RETURN_TO_COOKIE,
  SESSION_COOKIE,
  STATE_COOKIE,
  exchangeCodeForToken,
  fetchGitHubUser,
  getCallbackUrl,
  getSafeReturnTo,
  isGitHubAuthConfigured,
  parseIdentity
} from "@/lib/github-auth";
import { hasEntryIntent } from "@/lib/entry-routing";
import { resolveResumeSelection } from "@/lib/event-session";
import { setSessionCookie } from "@/lib/session-cookie";

export const dynamic = "force-dynamic";

function redirectWithError(origin: string, reason: string) {
  const url = new URL("/", origin);
  url.searchParams.set("auth_error", reason);
  return NextResponse.redirect(url);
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

  try {
    const { accessToken, scopes } = await exchangeCodeForToken({
      code,
      callbackUrl: getCallbackUrl(request)
    });
    const identity = await fetchGitHubUser(accessToken, scopes);

    // 認可前に見ていた場所へ戻す。無ければトップ。
    const returnTo = cookieStore.get(RETURN_TO_COOKIE)?.value;
    const safeReturnTo = getSafeReturnTo(returnTo, origin);

    const destination = new URL(safeReturnTo, origin);
    const resume = destination.pathname === "/" && !destination.hash &&
      !hasEntryIntent(Object.fromEntries(destination.searchParams))
      ? await resolveResumeSelection(identity, parseIdentity(cookieStore.get(SESSION_COOKIE)?.value))
      : null;
    if (resume) destination.pathname = "/dashboard";

    destination.searchParams.set("logged_in", "1");
    const response = NextResponse.redirect(destination);
    response.cookies.delete(RETURN_TO_COOKIE);
    setSessionCookie(response, resume ? { ...identity, ...resume } : identity);
    response.cookies.delete(STATE_COOKIE);

    return response;
  } catch {
    return redirectWithError(origin, "exchange_failed");
  }
}
