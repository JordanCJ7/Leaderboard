const NOISE_FILE_PATTERNS: RegExp[] = [
  /(^|\/)package-lock\.json$/i,
  /(^|\/)yarn\.lock$/i,
  /(^|\/)pnpm-lock\.yaml$/i,
  /(^|\/)bun\.lockb?$/i,
  /(^|\/)composer\.lock$/i,
  /(^|\/)Gemfile\.lock$/i,
  /(^|\/)Cargo\.lock$/i,
  /(^|\/)poetry\.lock$/i,
  /\.min\.(js|css)$/i,
  /\.map$/i,
  /\.snap$/i,
  /\.svg$/i,
  /\.(png|jpe?g|gif|webp|ico|avif|woff2?|ttf|eot|pdf|zip|mp4)$/i,
  /(^|\/)(dist|build|\.next|out|coverage|vendor|node_modules)\//i,
];

const TEST_FILE_PATTERNS: RegExp[] = [
  /\.(test|spec)\.[jt]sx?$/i,
  /\.(test|spec)\.(py|rb|go|java|kt|cs)$/i,
  /(^|\/)(__tests__|tests?|spec)\//i,
  /Test\.java$/i,
];

const BOT_LOGINS = new Set([
  "dependabot",
  "dependabot[bot]",
  "renovate",
  "renovate[bot]",
  "github-actions",
  "github-actions[bot]",
  "vercel",
  "vercel[bot]",
  "codecov",
  "codecov[bot]",
  "sonarcloud[bot]",
]);

const CONVENTIONAL_COMMIT_REGEX =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9._/-]+\))?!?: .{3,}/i;

const LINKED_ISSUE_REGEX = /(close[sd]?|fix(e[sd])?|resolve[sd]?|refs?)\s+(#[0-9]+|https:\/\/github\.com\/[^\s]+\/issues\/[0-9]+)/i;

export function isNoiseFile(filePath: string): boolean {
  return NOISE_FILE_PATTERNS.some((pattern) => pattern.test(filePath));
}

export function isTestFile(filePath: string): boolean {
  return TEST_FILE_PATTERNS.some((pattern) => pattern.test(filePath));
}

export function isBotLogin(login: string): boolean {
  const lower = login.toLowerCase();
  return lower.endsWith("[bot]") || BOT_LOGINS.has(lower);
}

export function isConventionalCommitMessage(message: string): boolean {
  const firstLine = message.split(/\r?\n/)[0]?.trim() ?? "";
  return CONVENTIONAL_COMMIT_REGEX.test(firstLine);
}

export function hasLinkedIssueReference(text: string | null | undefined): boolean {
  if (!text) return false;
  return LINKED_ISSUE_REGEX.test(text);
}

export function isStructuredMarkdown(text: string | null | undefined): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;
  return /(^|\n)(#{1,4}\s+|[-*]\s+|\d+\.\s+|```|- \[[ xX]\])/m.test(trimmed);
}

export function extractLabelNames(
  labels?: Array<string | { name?: string | null }> | null
): string[] {
  if (!labels || labels.length === 0) return [];
  const result: string[] = [];
  for (const label of labels) {
    const raw = typeof label === "string" ? label : label?.name;
    if (typeof raw === "string") {
      const normalized = raw.trim().toLowerCase();
      if (normalized.length > 0) {
        result.push(normalized);
      }
    }
  }
  return result;
}

export function hasNoIssueLabel(labels?: string[] | null): boolean {
  if (!labels || labels.length === 0) return false;
  return labels.some((label) => {
    const normalized = label.trim().toLowerCase();
    return (
      normalized === "no-issue" ||
      normalized === "no issue" ||
      normalized === "no_issue"
    );
  });
}

export function isMaintainerAssociation(
  association?: string | null
): boolean {
  if (!association) return false;
  const upper = association.toUpperCase();
  return upper === "OWNER" || upper === "MEMBER" || upper === "COLLABORATOR";
}

export function hasMultiLineCommitBody(message: string): boolean {
  const lines = message.split(/\r?\n/).slice(1);
  const body = lines.join("\n").trim();
  return body.length >= 20;
}

export interface FileDiffSummary {
  filename: string;
  additions: number;
  deletions: number;
}

export function calculateMeaningfulLines(files: FileDiffSummary[]): {
  meaningfulLines: number;
  hasTests: boolean;
  totalAdditions: number;
  totalDeletions: number;
  meaningfulFilesCount: number;
} {
  let meaningfulLines = 0;
  let hasTests = false;
  let totalAdditions = 0;
  let totalDeletions = 0;
  let meaningfulFilesCount = 0;

  for (const file of files) {
    totalAdditions += file.additions;
    totalDeletions += file.deletions;

    if (isTestFile(file.filename)) {
      hasTests = true;
    }

    if (!isNoiseFile(file.filename)) {
      meaningfulFilesCount += 1;
      meaningfulLines += file.additions + file.deletions;
    }
  }

  return {
    meaningfulLines,
    hasTests,
    totalAdditions,
    totalDeletions,
    meaningfulFilesCount,
  };
}
