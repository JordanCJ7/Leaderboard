import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCORING_WEIGHTS,
  inferDefaultRepoTier,
} from "../config";
import {
  calculateMeaningfulLines,
  isBotLogin,
  isConventionalCommitMessage,
  isNoiseFile,
  isTestFile,
} from "../filter";
import {
  computeAntiGamingFactor,
  scoreContributionEvent,
} from "../engine";
import { maskEventForViewer } from "../privacy";

describe("Layer 1 Deterministic Scoring & Quality Engine", () => {
  it("filters noise files and detects test files accurately", () => {
    expect(isNoiseFile("package-lock.json")).toBe(true);
    expect(isNoiseFile("apps/web/dist/bundle.min.js")).toBe(true);
    expect(isNoiseFile("public/logo.svg")).toBe(true);
    expect(isNoiseFile("src/lib/scoring/engine.ts")).toBe(false);

    expect(isTestFile("src/lib/scoring/__tests__/engine.test.ts")).toBe(true);
    expect(isTestFile("tests/e2e/login.spec.tsx")).toBe(true);
    expect(isTestFile("src/app/page.tsx")).toBe(false);

    const summary = calculateMeaningfulLines([
      { filename: "package-lock.json", additions: 2500, deletions: 1200 },
      { filename: "src/app/api/sync/route.ts", additions: 120, deletions: 20 },
      { filename: "src/app/api/sync/route.test.ts", additions: 60, deletions: 5 },
    ]);

    expect(summary.meaningfulLines).toBe(205);
    expect(summary.hasTests).toBe(true);
    expect(summary.totalAdditions).toBe(2680);
  });

  it("identifies bots and conventional commit messages", () => {
    expect(isBotLogin("dependabot[bot]")).toBe(true);
    expect(isBotLogin("github-actions[bot]")).toBe(true);
    expect(isBotLogin("kavindu-dev")).toBe(false);

    expect(isConventionalCommitMessage("feat(auth): add GitHub OAuth flow")).toBe(true);
    expect(isConventionalCommitMessage("fix: resolve prisma pooling issue")).toBe(true);
    expect(isConventionalCommitMessage("wip stuff")).toBe(false);
  });

  it("rewards high-quality merged PRs with CI, tests, and linked issues", () => {
    const highQuality = scoreContributionEvent(
      {
        type: "PR_MERGED",
        repoTierWeight: 1.5, // Production repo
        meaningfulLines: 250,
        ciPassed: true,
        hasTests: true,
        hasLinkedIssue: true,
        prBodyLength: 140,
      },
      DEFAULT_SCORING_WEIGHTS
    );

    // 1.0 + 0.15 + 0.15 + 0.10 + 0.05 = 1.45
    expect(highQuality.qualityMultiplier).toBe(1.45);
    expect(highQuality.repoTierWeight).toBe(1.5);
    expect(highQuality.finalScore).toBeGreaterThan(95);
    expect(highQuality.qualityBreakdown.map((r) => r.code)).toContain("CI_PASSED");
    expect(highQuality.qualityBreakdown.map((r) => r.code)).toContain("TESTS_INCLUDED");
  });

  it("penalizes oversized PRs and noise-only PRs", () => {
    const oversized = scoreContributionEvent(
      {
        type: "PR_MERGED",
        repoTierWeight: 1.0,
        meaningfulLines: 2400,
        ciPassed: false,
      },
      DEFAULT_SCORING_WEIGHTS
    );
    expect(oversized.qualityMultiplier).toBe(0.7);

    const noiseOnly = scoreContributionEvent(
      {
        type: "PR_MERGED",
        repoTierWeight: 1.0,
        meaningfulLines: 0,
      },
      DEFAULT_SCORING_WEIGHTS
    );
    expect(noiseOnly.qualityMultiplier).toBe(0.8);
  });

  it("distinguishes substantive code reviews from shallow LGTM and self-reviews", () => {
    const substantive = scoreContributionEvent({
      type: "CODE_REVIEW",
      repoTierWeight: 1.0,
      reviewCommentsCount: 3,
      reviewState: "CHANGES_REQUESTED",
      reviewBodyLength: 100,
      ledToChanges: true,
    });
    expect(substantive.basePoints).toBe(12);
    expect(substantive.qualityMultiplier).toBe(1.45);

    const shallow = scoreContributionEvent({
      type: "CODE_REVIEW",
      repoTierWeight: 1.0,
      reviewCommentsCount: 0,
      reviewState: "APPROVED",
      reviewBodyLength: 4,
    });
    expect(shallow.basePoints).toBe(2);
    expect(shallow.qualityMultiplier).toBe(0.5);
    expect(shallow.finalScore).toBe(1);

    const selfReview = scoreContributionEvent({
      type: "CODE_REVIEW",
      repoTierWeight: 1.5,
      isSelfReview: true,
    });
    expect(selfReview.finalScore).toBe(0);
  });

  it("applies daily anti-gaming diminishing returns after threshold", () => {
    expect(computeAntiGamingFactor("COMMIT", 0)).toBe(1);
    expect(computeAntiGamingFactor("COMMIT", 7)).toBe(1);
    expect(computeAntiGamingFactor("COMMIT", 8)).toBe(0.5);
    expect(computeAntiGamingFactor("COMMIT", 9)).toBe(0.25);
    expect(computeAntiGamingFactor("COMMIT", 12)).toBe(0.15);
  });

  it("tiers commit scores by meaningful source diff and blocks micro-commit spamming", () => {
    const emptyDiff = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 0,
    });
    expect(emptyDiff.basePoints).toBe(1);
    expect(emptyDiff.qualityMultiplier).toBe(0.7);
    expect(emptyDiff.finalScore).toBe(0.7);

    const microCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 3,
      sameDayLowValueCommitCount: 0,
    });
    expect(microCommit.basePoints).toBe(1.5);
    expect(microCommit.qualityMultiplier).toBe(0.75);
    expect(microCommit.qualityBreakdown.map((r) => r.code)).toContain("LOW_VALUE_COMMIT");

    const spamMicroCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 2,
      sameDayPriorCount: 2,
      sameDayLowValueCommitCount: 2,
    });
    expect(spamMicroCommit.antiGamingFactor).toBe(0.35);
    expect(spamMicroCommit.qualityMultiplier).toBe(0.5);
    expect(spamMicroCommit.qualityBreakdown.map((r) => r.code)).toContain(
      "LOW_VALUE_COMMIT_SPAM"
    );

    const substantiveCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 80,
      isConventionalCommit: true,
      hasTests: true,
    });
    expect(substantiveCommit.basePoints).toBe(6);
    expect(substantiveCommit.qualityMultiplier).toBe(1.3);
    expect(substantiveCommit.finalScore).toBe(7.8);

    const majorCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 220,
      isConventionalCommit: true,
    });
    expect(majorCommit.basePoints).toBe(8);
    expect(majorCommit.qualityMultiplier).toBe(1.2);
    expect(majorCommit.finalScore).toBe(9.6);

    const oversizedCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 2000,
    });
    expect(oversizedCommit.qualityMultiplier).toBe(0.85);
    expect(oversizedCommit.qualityBreakdown.map((r) => r.code)).toContain(
      "OVERSIZED_COMMIT"
    );

    // 10 spam micro-commits in one day should still score far less than 1 substantive tested commit
    let spamTotal = 0;
    for (let i = 0; i < 10; i++) {
      spamTotal += scoreContributionEvent({
        type: "COMMIT",
        repoTierWeight: 1.0,
        meaningfulLines: 2,
        sameDayPriorCount: i,
        sameDayLowValueCommitCount: i,
      }).finalScore;
    }
    expect(spamTotal).toBeLessThan(substantiveCommit.finalScore);
  });

  it("infers default SLIIT SESC repository tiers accurately", () => {
    expect(inferDefaultRepoTier("events-portal", false).tier).toBe("PRODUCTION");
    expect(inferDefaultRepoTier("Year3-Sem2", false).tier).toBe("ACADEMIC");
    expect(
      inferDefaultRepoTier("git-session-git-101-github-starter-course", false).tier
    ).toBe("EXCLUDED");
    expect(inferDefaultRepoTier("links", false).tier).toBe("COMMUNITY");
    expect(inferDefaultRepoTier("events-portal", true).tier).toBe("EXCLUDED");
  });

  it("masks private repo details for public visitors while preserving scores for SESC members", () => {
    const sample = {
      id: "ev-1",
      type: "PR_MERGED" as const,
      title: "PR #12: Secret Committee Tool",
      url: "https://github.com/sliitsesc/sesc-internal-ops/pull/12",
      isPrivateRepo: true,
      repositoryName: "sesc-internal-ops",
    };

    const publicView = maskEventForViewer(sample, false);
    expect(publicView.title).toBe("Private Pull Request (Merged)");
    expect(publicView.url).toBeNull();
    expect(publicView.repositoryName).toBe("Private Repository (SESC Internal)");

    const memberView = maskEventForViewer(sample, true);
    expect(memberView.title).toBe(sample.title);
    expect(memberView.url).toBe(sample.url);
    expect(memberView.repositoryName).toBe("sesc-internal-ops");
  });
});
