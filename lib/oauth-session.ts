import { NextResponse } from "next/server";
import { hasEntryIntent } from "@/lib/entry-routing";
import { resolveResumeSelection } from "@/lib/event-session";
import { getSafeReturnTo, type GitHubIdentity } from "@/lib/github-auth";
import { setSessionCookie } from "@/lib/session-cookie";

export async function finishLogin(origin: string, returnTo: string | undefined, identity: GitHubIdentity, previous: GitHubIdentity | null) {
  const destination = new URL(getSafeReturnTo(returnTo, origin), origin);
  const resume = destination.pathname === "/" && !destination.hash &&
    !hasEntryIntent(Object.fromEntries(destination.searchParams))
    ? await resolveResumeSelection(identity, previous)
    : null;
  if (resume) destination.pathname = "/dashboard";
  destination.searchParams.set("logged_in", "1");
  const response = NextResponse.redirect(destination);
  setSessionCookie(response, resume ? { ...identity, ...resume } : identity);
  return response;
}
