import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { parseIdentity, SESSION_COOKIE } from "@/lib/github-auth";
import { identityFromGoogle, LoginLinkConflict } from "@/lib/google-accounts";
import { isGoogleAuthConfigured } from "@/lib/google-config";
import { GOOGLE_FLOW_COOKIE, readGoogleFlow, readGoogleProfile } from "@/lib/google-oauth";
import { finishLogin } from "@/lib/oauth-session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const jar = await cookies();
  const flow = readGoogleFlow(jar.get(GOOGLE_FLOW_COOKIE)?.value);
  const previous = parseIdentity(jar.get(SESSION_COOKIE)?.value);
  function fail(error: string) {
    const response = NextResponse.redirect(new URL(`/?role=admin&auth_error=${error}`, url));
    response.cookies.delete(GOOGLE_FLOW_COOKIE);
    return response;
  }

  if (!isGoogleAuthConfigured()) return fail("google_unavailable");
  if (!flow || !flow.state || url.searchParams.get("state") !== flow.state) return fail("state_mismatch");
  if (url.searchParams.has("error")) return fail("denied");
  const code = url.searchParams.get("code");
  if (!code) return fail("state_mismatch");
  if (flow.linkTo && (!previous || previous.login !== flow.linkTo || previous.githubId <= 0 || previous.googleLinked)) {
    return fail("link_invalid");
  }

  let stage = "provider";
  try {
    const profile = await readGoogleProfile(request, code, flow);
    stage = "account";
    const identity = await identityFromGoogle(profile, flow.linkTo ? previous ?? undefined : undefined);
    stage = "session";
    const response = await finishLogin(url.origin, flow.returnTo, identity, previous);
    response.cookies.delete(GOOGLE_FLOW_COOKIE);
    return response;
  } catch (error) {
    const failure = error as { code?: unknown; response?: { status?: unknown; data?: { error?: unknown } } } | null;
    const code = failure?.response?.data?.error ?? failure?.code;
    // Record the failed stage and service error code, without tokens, profiles or credentials.
    console.error("Google sign-in failed", {
      stage,
      code: typeof code === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(code) ? code : undefined,
      status: typeof failure?.response?.status === "number" ? failure.response.status : undefined
    });
    return fail(error instanceof LoginLinkConflict ? "link_conflict" : "google_failed");
  }
}
