import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";

export function getGitHubOrgName(): string {
  return process.env.GITHUB_ORG?.trim() || "sliitsesc";
}

export function isGitHubIngestionConfigured(): boolean {
  const hasApp = Boolean(
    process.env.GITHUB_APP_ID &&
      process.env.GITHUB_APP_PRIVATE_KEY &&
      process.env.GITHUB_APP_INSTALLATION_ID
  );
  const hasToken = Boolean(process.env.GITHUB_TOKEN);
  return hasApp || hasToken;
}

export function getGitHubClient(): Octokit {
  const appId = process.env.GITHUB_APP_ID?.trim();
  const privateKeyRaw = process.env.GITHUB_APP_PRIVATE_KEY?.trim();
  const installationIdRaw = process.env.GITHUB_APP_INSTALLATION_ID?.trim();

  if (appId && privateKeyRaw && installationIdRaw) {
    const privateKey = privateKeyRaw.replace(/\\n/g, "\n");
    const installationId = Number(installationIdRaw);
    if (!Number.isFinite(installationId) || installationId <= 0) {
      throw new Error("GITHUB_APP_INSTALLATION_ID must be a positive integer.");
    }

    return new Octokit({
      authStrategy: createAppAuth,
      auth: {
        appId,
        privateKey,
        installationId,
      },
      userAgent: "sliitsesc-leaderboard/1.0",
    });
  }

  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    return new Octokit({
      auth: token,
      userAgent: "sliitsesc-leaderboard/1.0",
    });
  }

  throw new Error(
    "GitHub credentials are not configured. Set GITHUB_APP_ID/GITHUB_APP_PRIVATE_KEY/GITHUB_APP_INSTALLATION_ID or GITHUB_TOKEN."
  );
}
