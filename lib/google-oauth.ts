import { randomBytes } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";

export const GOOGLE_FLOW_COOKIE = "hackradar-google-flow";

export type GoogleFlow = {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  linkTo?: string;
};

function getClient(request: Request) {
  return new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID?.trim(),
    process.env.GOOGLE_CLIENT_SECRET?.trim(),
    process.env.GOOGLE_OAUTH_CALLBACK_URL?.trim() || new URL("/api/auth/google/callback", request.url).toString()
  );
}

export async function startGoogleFlow(request: Request, returnTo: string, linkTo?: string) {
  const client = getClient(request);
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const flow: GoogleFlow = {
    state: randomBytes(32).toString("base64url"),
    nonce: randomBytes(32).toString("base64url"),
    verifier: codeVerifier,
    returnTo,
    linkTo
  };
  const url = new URL(client.generateAuthUrl({
    scope: ["openid", "profile"],
    state: flow.state,
    code_challenge_method: CodeChallengeMethod.S256,
    code_challenge: codeChallenge,
    prompt: "select_account"
  }));
  url.searchParams.set("nonce", flow.nonce);
  return { flow, url };
}

export function readGoogleFlow(value: string | undefined): GoogleFlow | null {
  if (!value) return null;
  try {
    const flow = JSON.parse(value) as Partial<GoogleFlow>;
    if (typeof flow.state !== "string" || typeof flow.nonce !== "string" ||
      typeof flow.verifier !== "string" || typeof flow.returnTo !== "string" ||
      (flow.linkTo !== undefined && typeof flow.linkTo !== "string")) return null;
    return flow as GoogleFlow;
  } catch {
    return null;
  }
}

export async function readGoogleProfile(request: Request, code: string, flow: GoogleFlow) {
  const client = getClient(request);
  const { tokens } = await client.getToken({ code, codeVerifier: flow.verifier });
  if (!tokens.id_token) throw new Error("Google did not return an ID token.");
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID?.trim() });
  const profile = ticket.getPayload();
  if (!profile?.sub || profile.nonce !== flow.nonce) throw new Error("Invalid Google identity.");
  return { subject: profile.sub, name: profile.name?.trim() || "Googleユーザー" };
}
