import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { EVENT_PICKER_PATH } from "@/lib/entry-routing";
import { isGoogleAuthConfigured } from "@/lib/google-config";
import {
  RETURN_TO_COOKIE,
  GITHUB_LINK_COOKIE,
  SESSION_COOKIE,
  STATE_COOKIE,
  buildAuthorizeUrl,
  createOAuthState,
  getCallbackUrl,
  getSafeReturnTo,
  isGitHubAuthConfigured,
  parseIdentity
} from "@/lib/github-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;

  if (!isGitHubAuthConfigured()) {
    const failed = new URL("/", origin);
    failed.searchParams.set("auth_error", "not_configured");
    return NextResponse.redirect(failed);
  }

  const state = createOAuthState();
  const linking = requestUrl.searchParams.get("link") === "1";
  const previous = linking ? parseIdentity((await cookies()).get(SESSION_COOKIE)?.value) : null;
  if (linking && (!isGoogleAuthConfigured() || previous?.signInProvider !== "google")) {
    return NextResponse.redirect(new URL("/?role=admin&auth_error=link_invalid", origin));
  }
  const callbackUrl = getCallbackUrl(request);
  // ?private=1 のときだけ repo スコープを足して、プライベートも一覧に出せるようにする。
  const includePrivate = requestUrl.searchParams.get("private") === "1";
  const response = NextResponse.redirect(
    buildAuthorizeUrl({ state, callbackUrl, includePrivate })
  );

  // ログイン後にどこへ戻すか。開いたリダイレクトを避けるため、
  // 自サイト内の相対パスだけを受け付ける。
  const cookieOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600
  };
  const returnTo = linking ? EVENT_PICKER_PATH : getSafeReturnTo(requestUrl.searchParams.get("return_to"), origin);
  // Always overwrite an earlier login attempt's destination, including when omitted.
  response.cookies.set(RETURN_TO_COOKIE, returnTo, cookieOptions);
  response.cookies.set(STATE_COOKIE, state, cookieOptions);
  if (previous) response.cookies.set(GITHUB_LINK_COOKIE, previous.login, cookieOptions);
  else response.cookies.delete(GITHUB_LINK_COOKIE);

  return response;
}
