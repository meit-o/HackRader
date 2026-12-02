import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { EVENT_PICKER_PATH } from "@/lib/entry-routing";
import { getSafeReturnTo, parseIdentity, SESSION_COOKIE } from "@/lib/github-auth";
import { isGoogleAuthConfigured } from "@/lib/google-config";
import { GOOGLE_FLOW_COOKIE, startGoogleFlow } from "@/lib/google-oauth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!isGoogleAuthConfigured()) return NextResponse.redirect(new URL("/?role=admin&auth_error=google_unavailable", url));

  const linking = url.searchParams.get("link") === "1";
  const identity = linking ? parseIdentity((await cookies()).get(SESSION_COOKIE)?.value) : null;
  if (linking && (!identity || identity.githubId <= 0 || identity.googleLinked)) {
    return NextResponse.redirect(new URL("/?role=admin&auth_error=link_invalid", url));
  }

  const returnTo = linking ? EVENT_PICKER_PATH : getSafeReturnTo(url.searchParams.get("return_to"), url.origin);
  const { flow, url: providerUrl } = await startGoogleFlow(request, returnTo, identity?.login);
  const response = NextResponse.redirect(providerUrl);
  response.cookies.set(GOOGLE_FLOW_COOKIE, JSON.stringify(flow), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600
  });
  return response;
}
