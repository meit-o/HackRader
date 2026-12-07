import { describe, expect, it } from "vitest";
import { normalizeGitHubOrganization } from "@/lib/github-organization-input";

describe("normalizeGitHubOrganization", () => {
  it.each([
    ["  58hackathon  ", "58hackathon"],
    ["Octo-Org", "Octo-Org"],
    ["a", "a"],
    ["a".repeat(39), "a".repeat(39)],
    ["https://github.com/58hackathon", "58hackathon"],
    [" https://github.com/Octo-Org/ ", "Octo-Org"],
    ["https://GITHUB.COM/58hackathon?tab=repositories#top", "58hackathon"],
    ["github.com/58hackathon", "58hackathon"],
    ["https://github.com/orgs/58hackathon", "58hackathon"],
    ["https://github.com/orgs/58hackathon/repositories/", "58hackathon"],
    ["https://github.com/orgs/58hackathon/repositories?type=all", "58hackathon"],
    [`https://github.com/${"a".repeat(39)}`, "a".repeat(39)]
  ])("normalizes %s to an Organization name", (input, expected) => {
    expect(normalizeGitHubOrganization(input)).toBe(expected);
  });

  it.each([
    "", "  ", "a".repeat(40), "-org", "org-", "org_name", "org name", "組織",
    "http://github.com/58hackathon", "https://example.com/58hackathon",
    "https://github.com.example.com/58hackathon", "https://github.com@evil.example/58hackathon",
    "https://user:password@github.com/58hackathon", "https://github.com:8443/58hackathon",
    "https://github.com", "https://github.com/58hackathon/project",
    "https://github.com/orgs/58hackathon/repositories/project",
    "https://github.com/org%2Fname", "https://github.com/org%20name",
    `https://github.com/${"a".repeat(40)}`
  ])("rejects invalid Organization input %s", (input) => {
    expect(() => normalizeGitHubOrganization(input)).toThrow("Organization名または https://github.com/organization");
  });
});
