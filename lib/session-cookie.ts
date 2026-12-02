import type { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE, serializeIdentity, type GitHubIdentity } from "@/lib/github-auth";

function writeSessionCookie(response: NextResponse, value: string, maxAge: number) {
  response.cookies.set(SESSION_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge
  });
}

export function setSessionCookie(response: NextResponse, identity: GitHubIdentity) {
  writeSessionCookie(response, serializeIdentity(identity), SESSION_MAX_AGE);
}

export function clearSessionCookie(response: NextResponse) {
  writeSessionCookie(response, "", 0);
}
