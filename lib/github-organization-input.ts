export const organizationNamePattern = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

/** Organization名とGitHubのOrganization URLを、APIに渡す名前へそろえる。 */
export function normalizeGitHubOrganization(input: string): string {
  const value = input.trim();
  if (organizationNamePattern.test(value)) return value;

  const message = "Organization名または https://github.com/organization の形式で入力してください。";
  let url: URL;
  try {
    url = new URL(/^github\.com\//i.test(value) ? `https://${value}` : value);
  } catch {
    throw new Error(message);
  }

  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com" ||
      url.username || url.password || url.port) {
    throw new Error(message);
  }

  // GitHubのOrganizationトップと、Organizationのリポジトリ一覧URLを受け付ける。
  const match = /^\/([A-Za-z0-9-]+)\/?$/.exec(url.pathname) ??
    /^\/orgs\/([A-Za-z0-9-]+)(?:\/repositories)?\/?$/.exec(url.pathname);
  const organization = match?.[1];
  if (!organization || !organizationNamePattern.test(organization)) throw new Error(message);

  return organization;
}
