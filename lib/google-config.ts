import { isGitHubAuthConfigured } from "@/lib/github-auth";

export function isGoogleAuthConfigured(): boolean {
  return isGitHubAuthConfigured() && Boolean(
    process.env.DATABASE_URL && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
}
