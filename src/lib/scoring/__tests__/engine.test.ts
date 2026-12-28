import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCORING_WEIGHTS,
  inferDefaultRepoTier,
} from "../config";
import {
  calculateMeaningfulLines,
  extractLabelNames,
  hasMultiLineCommitBody,
  hasNoIssueLabel,
  isBotLogin,
  isConventionalCommitMessage,
  isNoiseFile,
  isStructuredMarkdown,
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

  it("identifies bots, conventional commits, structured markdown, and no-issue labels", () => {
    expect(isBotLogin("dependabot[bot]")).toBe(true);
    expect(isBotLogin("github-actions[bot]")).toBe(true);
    expect(isBotLogin("kavindu-dev")).toBe(false);

    expect(isConventionalCommitMessage("feat(auth): add GitHub OAuth flow")).toBe(true);
    expect(isConventionalCommitMessage("fix: resolve prisma pooling issue")).toBe(true);
    expect(isConventionalCommitMessage("wip stuff")).toBe(false);

    // No 120-char gate on structured markdown anymore
    expect(isStructuredMarkdown("## Steps\n- Open page\n- Click Save")).toBe(true);
    expect(isStructuredMarkdown("just a short sentence")).toBe(false);

    const labels = extractLabelNames([{ name: "Bug" }, { name: "No-Issue" }, "enhancement"]);
    expect(labels).toEqual(["bug", "no-issue", "enhancement"]);
    expect(hasNoIssueLabel(labels)).toBe(true);
    expect(hasNoIssueLabel(["bug", "docs"])).toBe(false);

    expect(hasMultiLineCommitBody("fix: handle null\n\nAdded guard before reading user.id")).toBe(true);
    expect(hasMultiLineCommitBody("fix: handle null")).toBe(false);
  });

  it("separates context length (base points) from hygiene (quality) and reaches [0.50x, 1.50x] for PRs", () => {
    const shortBodyPr = scoreContributionEvent(
      {
        type: "PR_MERGED",
        repoTierWeight: 1.5,
        meaningfulLines: 250,
        ciPassed: true,
        hasTests: true,
        hasLinkedIssue: true,
        prBodyLength: 20,
      },
      DEFAULT_SCORING_WEIGHTS
    );

    const longBodyPr = scoreContributionEvent(
      {
        type: "PR_MERGED",
        repoTierWeight: 1.5,
        meaningfulLines: 250,
        ciPassed: true,
        hasTests: true,
        hasLinkedIssue: true,
        prBodyLength: 320,
      },
      DEFAULT_SCORING_WEIGHTS
    );

    // Both reach 1.50x quality: 1.0 + 0.15 + 0.15 + 0.10 + 0.10 = 1.50
    expect(shortBodyPr.qualityMultiplier).toBe(1.5);
    expect(longBodyPr.qualityMultiplier).toBe(1.5);
    // Body length only increases basePoints (+4 for >=250 chars)
    expect(longBodyPr.basePoints - shortBodyPr.basePoints).toBe(4);
    expect(longBodyPr.qualityBreakdown.map((r) => r.code)).toContain("CI_PASSED");
    expect(longBodyPr.qualityBreakdown.map((r) => r.code)).toContain("TESTS_INCLUDED");
    expect(longBodyPr.qualityBreakdown.map((r) => r.code)).toContain("FOCUSED_SCOPE");

    // Maintainer no-issue label grants the linked-issue quality bonus
    const noIssuePr = scoreContributionEvent(
      {
        type: "PR_MERGED",
        repoTierWeight: 1.0,
        meaningfulLines: 120,
        ciPassed: true,
        hasTests: true,
        hasLinkedIssue: false,
        hasNoIssueLabel: true,
      },
      DEFAULT_SCORING_WEIGHTS
    );
    expect(noIssuePr.qualityMultiplier).toBe(1.5);
    expect(noIssuePr.qualityBreakdown.map((r) => r.code)).toContain("NO_ISSUE_LABEL");

    // Minimum 0.50x is reachable on failing noise-only PR
    const worstPr = scoreContributionEvent(
      {
        type: "PR_MERGED",
        repoTierWeight: 1.0,
        meaningfulLines: 0,
        ciPassed: false,
      },
      DEFAULT_SCORING_WEIGHTS
    );
    expect(worstPr.qualityMultiplier).toBe(0.5);
  });

  it("scores code reviews in 5–25 pts, reaches [0.50x, 1.50x], and enforces monotonic quality per PR", () => {
    const round1 = scoreContributionEvent({
      type: "CODE_REVIEW",
      repoTierWeight: 1.0,
      reviewCommentsCount: 3,
      reviewState: "CHANGES_REQUESTED",
      reviewBodyLength: 100,
      ledToChanges: true,
    });
    expect(round1.basePoints).toBe(15);
    expect(round1.qualityMultiplier).toBe(1.5);

    const comprehensive = scoreContributionEvent({
      type: "CODE_REVIEW",
      repoTierWeight: 1.0,
      reviewCommentsCount: 7,
      reviewState: "CHANGES_REQUESTED",
      reviewBodyLength: 260,
      ledToChanges: true,
    });
    expect(comprehensive.basePoints).toBe(25);
    expect(comprehensive.qualityMultiplier).toBe(1.5);

    // Follow-up approval after round1 (1.35x -> boosted to 1.50x, never drops to 0.50x!)
    const followUpApproval = scoreContributionEvent({
      type: "CODE_REVIEW",
      repoTierWeight: 1.0,
      reviewCommentsCount: 0,
      reviewState: "APPROVED",
      reviewBodyLength: 4,
      priorPrReviewQuality: 1.35,
      priorPrReviewCount: 1,
    });
    expect(followUpApproval.basePoints).toBe(5);
    expect(followUpApproval.qualityMultiplier).toBe(1.5);
    expect(followUpApproval.qualityBreakdown.map((r) => r.code)).toContain(
      "REVIEW_LOOP_COMPLETED"
    );

    // Follow-up spam beyond 2 prior rounds on the same PR awards 0 base pts and still keeps quality floor
    const extraFollowUp = scoreContributionEvent({
      type: "CODE_REVIEW",
      repoTierWeight: 1.0,
      reviewCommentsCount: 0,
      reviewState: "COMMENTED",
      reviewBodyLength: 2,
      priorPrReviewQuality: 1.45,
      priorPrReviewCount: 2,
    });
    expect(extraFollowUp.basePoints).toBe(0);
    expect(extraFollowUp.qualityMultiplier).toBe(1.45);
    expect(extraFollowUp.finalScore).toBe(0);

    // Standalone zero-substance review with NO prior review on PR still hits 0.50x
    const shallow = scoreContributionEvent({
      type: "CODE_REVIEW",
      repoTierWeight: 1.0,
      reviewCommentsCount: 0,
      reviewState: "APPROVED",
      reviewBodyLength: 4,
    });
    expect(shallow.basePoints).toBe(5);
    expect(shallow.qualityMultiplier).toBe(0.5);
    expect(shallow.finalScore).toBe(2.5);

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

  it("tiers commit base points, avoids penalizing clean small bugfixes, reaches [0.50x, 1.50x], and blocks micro-commit spam", () => {
    // Clean surgical 5-line bugfix with conventional message & test reaches 1.50x quality
    const cleanSmallBugfix = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 5,
      isConventionalCommit: true,
      hasTests: true,
      sameDayLowValueCommitCount: 0,
    });
    expect(cleanSmallBugfix.basePoints).toBe(1.5);
    expect(cleanSmallBugfix.qualityMultiplier).toBe(1.5);
    expect(cleanSmallBugfix.qualityBreakdown.map((r) => r.code)).not.toContain(
      "LOW_VALUE_COMMIT"
    );

    const emptyDiff = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 0,
    });
    expect(emptyDiff.basePoints).toBe(1);
    expect(emptyDiff.qualityMultiplier).toBe(0.75);

    // Spam micro-commit (>2 low-diff commits/day) hits 0.50x quality & decay
    const spamMicroCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 2,
      sameDayPriorCount: 2,
      sameDayLowValueCommitCount: 2,
    });
    expect(spamMicroCommit.antiGamingFactor).toBe(0.35);
    expect(spamMicroCommit.qualityMultiplier).toBe(0.8);
    expect(spamMicroCommit.qualityBreakdown.map((r) => r.code)).toContain(
      "LOW_VALUE_COMMIT_SPAM"
    );

    const substantiveCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 80,
      isConventionalCommit: true,
      hasTests: true,
      commitHasBody: true,
    });
    expect(substantiveCommit.basePoints).toBe(7); // 4 + 2 + 1 body
    expect(substantiveCommit.qualityMultiplier).toBe(1.5);
    expect(substantiveCommit.finalScore).toBe(10.5);

    const majorCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 220,
      isConventionalCommit: true,
    });
    expect(majorCommit.basePoints).toBe(8);
    expect(majorCommit.qualityMultiplier).toBe(1.3);

    const worstCommit = scoreContributionEvent({
      type: "COMMIT",
      repoTierWeight: 1.0,
      meaningfulLines: 0,
      sameDayPriorCount: 3,
      sameDayLowValueCommitCount: 3,
    });
    expect(worstCommit.qualityMultiplier).toBe(0.5);

    // 10 spam micro-commits in one day still score far less than 1 substantive tested commit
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

  it("scores issues in 5–15 pts, reaches [0.50x, 1.50x], and treats triage/comments as Option B points-only", () => {
    const exemplaryIssue = scoreContributionEvent({
      type: "ISSUE_OPENED",
      repoTierWeight: 1.0,
      issueBodyLength: 300,
      issueTitleLength: 35,
      issueHasLabels: true,
      isStructuredIssue: true,
    });
    expect(exemplaryIssue.basePoints).toBe(15);
    expect(exemplaryIssue.qualityMultiplier).toBe(1.5);

    const detailedIssue = scoreContributionEvent({
      type: "ISSUE_OPENED",
      repoTierWeight: 1.0,
      issueBodyLength: 100,
      issueTitleLength: 20,
      issueHasLabels: false,
      isStructuredIssue: false,
    });
    expect(detailedIssue.basePoints).toBe(10);

    const minimalBadIssue = scoreContributionEvent({
      type: "ISSUE_OPENED",
      repoTierWeight: 1.0,
      issueBodyLength: 5,
      issueTitleLength: 4,
      issueHasLabels: false,
      isStructuredIssue: false,
    });
    expect(minimalBadIssue.basePoints).toBe(5);
    expect(minimalBadIssue.qualityMultiplier).toBe(0.5);

    const labelTriage = scoreContributionEvent({
      type: "ISSUE_TRIAGED",
      repoTierWeight: 1.0,
      triageActionKind: "label",
    });
    expect(labelTriage.basePoints).toBe(5);
    expect(labelTriage.qualityMultiplier).toBe(1.0);

    const deepComment = scoreContributionEvent({
      type: "ISSUE_TRIAGED",
      repoTierWeight: 1.0,
      triageActionKind: "comment",
      triageBodyLength: 300,
    });
    expect(deepComment.basePoints).toBe(15);
    expect(deepComment.qualityMultiplier).toBe(1.0);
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
