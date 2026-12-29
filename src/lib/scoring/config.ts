import type { RepoTier } from "@prisma/client";

export interface MultiRepoTierRule {
  minCredits: number;
  multiplier: number;
  label: string;
}

export interface MultiRepoConfig {
  enabled: boolean;
  minScorePerRepo: number;
  minMergedPrsPerRepo: number;
  minSubstantiveReviewsPerRepo: number;
  tierCredits: Record<RepoTier, number>;
  maxSingleRepoShareForHighBonus: number;
  balancedSpreadCapMultiplier: number;
  tiers: MultiRepoTierRule[];
}

export interface ScoringWeights {
  basePoints: {
    PR_MERGED: number;
    PR_MERGED_LOC_LOG_SCALE: number;
    PR_MERGED_LOC_BONUS_CAP: number;
    PR_BODY_DETAILED_BONUS: number;
    PR_BODY_COMPREHENSIVE_BONUS: number;
    PR_OPENED: number;
    CODE_REVIEW_SUBSTANTIVE: number;
    CODE_REVIEW_DETAILED: number;
    CODE_REVIEW_DEEP: number;
    CODE_REVIEW_COMPREHENSIVE: number;
    CODE_REVIEW_SHALLOW: number;
    COMMIT: number;
    COMMIT_TRIVIAL: number;
    COMMIT_SUBSTANTIVE_BONUS: number;
    COMMIT_MAJOR_BONUS: number;
    COMMIT_BODY_BONUS: number;
    ISSUE_OPENED_DETAILED: number;
    ISSUE_OPENED_COMPREHENSIVE: number;
    ISSUE_OPENED_MINIMAL: number;
    ISSUE_TRIAGED: number;
    ISSUE_TRIAGED_DETAILED: number;
    ISSUE_TRIAGED_COMPREHENSIVE: number;
    ISSUE_COMMENT: number;
  };
  repoTiers: Record<RepoTier, number>;
  qualityRules: {
    prCiPassed: number;
    prCiFailed: number;
    prHasTests: number;
    prLinkedIssue: number;
    prFocusedScopeBonus: number;
    prClearDescription: number;
    prOversizedPenalty: number;
    prNoMeaningfulLinesPenalty: number;
    reviewInlineCommentsBonus: number;
    reviewLedToChangesBonus: number;
    reviewConstructiveBonus: number;
    reviewDetailedBodyBonus: number;
    reviewShallowPenalty: number;
    commitConventionalBonus: number;
    commitHasTestsBonus: number;
    commitCleanScopeBonus: number;
    commitSubstantiveValueBonus: number;
    commitLowValuePenalty: number;
    commitEmptyDiffPenalty: number;
    commitSpamBurstPenalty: number;
    commitOversizedPenalty: number;
    issueStructuredBonus: number;
    issueLabeledBonus: number;
    issueActionableTitleBonus: number;
    issueMinimalPenalty: number;
    issueVagueTitlePenalty: number;
    minMultiplier: number;
    maxMultiplier: number;
  };
  antiGaming: {
    dailyCommitFullCreditLimit: number;
    lowValueCommitMaxLines: number;
    dailyLowValueCommitLimit: number;
    lowValueCommitDecayFactor: number;
    minLowValueCommitFactor: number;
    dailyIssueCommentFullCreditLimit: number;
    dailyReviewFullCreditLimit: number;
    diminishingStepFactor: number;
    minAntiGamingFactor: number;
  };
  multiRepo: MultiRepoConfig;
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  basePoints: {
    PR_MERGED: 25,
    PR_MERGED_LOC_LOG_SCALE: 3,
    PR_MERGED_LOC_BONUS_CAP: 25,
    PR_BODY_DETAILED_BONUS: 2,
    PR_BODY_COMPREHENSIVE_BONUS: 4,
    PR_OPENED: 4,
    CODE_REVIEW_SHALLOW: 5,
    CODE_REVIEW_SUBSTANTIVE: 10,
    CODE_REVIEW_DETAILED: 15,
    CODE_REVIEW_DEEP: 20,
    CODE_REVIEW_COMPREHENSIVE: 25,
    COMMIT: 4,
    COMMIT_TRIVIAL: 1.5,
    COMMIT_SUBSTANTIVE_BONUS: 2,
    COMMIT_MAJOR_BONUS: 4,
    COMMIT_BODY_BONUS: 1,
    ISSUE_OPENED_MINIMAL: 5,
    ISSUE_OPENED_DETAILED: 10,
    ISSUE_OPENED_COMPREHENSIVE: 15,
    ISSUE_TRIAGED: 5,
    ISSUE_TRIAGED_DETAILED: 10,
    ISSUE_TRIAGED_COMPREHENSIVE: 15,
    ISSUE_COMMENT: 5,
  },
  repoTiers: {
    PRODUCTION: 1.5,
    COMMUNITY: 1.0,
    ACADEMIC: 0.5,
    EXCLUDED: 0.0,
  },
  qualityRules: {
    prCiPassed: 0.15,
    prCiFailed: -0.25,
    prHasTests: 0.15,
    prLinkedIssue: 0.1,
    prFocusedScopeBonus: 0.1,
    prClearDescription: 0,
    prOversizedPenalty: -0.15,
    prNoMeaningfulLinesPenalty: -0.25,
    reviewInlineCommentsBonus: 0.2,
    reviewLedToChangesBonus: 0.15,
    reviewConstructiveBonus: 0.15,
    reviewDetailedBodyBonus: 0,
    reviewShallowPenalty: -0.5,
    commitConventionalBonus: 0.2,
    commitHasTestsBonus: 0.2,
    commitCleanScopeBonus: 0.1,
    commitSubstantiveValueBonus: 0,
    commitLowValuePenalty: 0,
    commitEmptyDiffPenalty: -0.25,
    commitSpamBurstPenalty: -0.3,
    commitOversizedPenalty: -0.2,
    issueStructuredBonus: 0.25,
    issueLabeledBonus: 0.15,
    issueActionableTitleBonus: 0.1,
    issueMinimalPenalty: -0.35,
    issueVagueTitlePenalty: -0.15,
    minMultiplier: 0.5,
    maxMultiplier: 1.5,
  },
  antiGaming: {
    dailyCommitFullCreditLimit: 8,
    lowValueCommitMaxLines: 10,
    dailyLowValueCommitLimit: 2,
    lowValueCommitDecayFactor: 0.35,
    minLowValueCommitFactor: 0.05,
    dailyIssueCommentFullCreditLimit: 10,
    dailyReviewFullCreditLimit: 12,
    diminishingStepFactor: 0.5,
    minAntiGamingFactor: 0.15,
  },
  multiRepo: {
    enabled: true,
    minScorePerRepo: 35,
    minMergedPrsPerRepo: 2,
    minSubstantiveReviewsPerRepo: 3,
    tierCredits: {
      PRODUCTION: 1.25,
      COMMUNITY: 1.0,
      ACADEMIC: 0.5,
      EXCLUDED: 0.0,
    },
    maxSingleRepoShareForHighBonus: 0.85,
    balancedSpreadCapMultiplier: 1.05,
    tiers: [
      { minCredits: 3, multiplier: 1.05, label: "Cross-Repo Active (3+)" },
      { minCredits: 4, multiplier: 1.15, label: "Multi-Repo Core (4-5)" },
      { minCredits: 6, multiplier: 1.25, label: "Org Pillar (6-7)" },
      { minCredits: 8, multiplier: 1.35, label: "Org Architect (8+)" },
    ],
  },
};

const PRODUCTION_REPOS = new Set([
  "events-portal",
  "rheumaconnect-fe",
  "rheumaconnect-be",
  "qr-attendance-scanner",
  "exhibition-navigation-app",
  "event-navigation-dashboard",
  "event-navigation-app-fe",
  "t-shirt-tracking-web",
]);

const ACADEMIC_PATTERNS = [
  /^year\d+-sem\d+$/i,
  /^design-patterns-collection$/i,
  /^swift-fundamentals$/i,
  /^express-graphql$/i,
];

const EXCLUDED_PATTERNS = [
  /^git-session-/i,
  /^github-starter-/i,
  /^\.github$/i,
];

export function inferDefaultRepoTier(
  repoName: string,
  isArchived: boolean,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): { tier: RepoTier; weight: number } {
  if (isArchived || EXCLUDED_PATTERNS.some((pattern) => pattern.test(repoName))) {
    return { tier: "EXCLUDED", weight: weights.repoTiers.EXCLUDED };
  }

  const normalized = repoName.toLowerCase();
  if (PRODUCTION_REPOS.has(normalized)) {
    return { tier: "PRODUCTION", weight: weights.repoTiers.PRODUCTION };
  }

  if (ACADEMIC_PATTERNS.some((pattern) => pattern.test(repoName))) {
    return { tier: "ACADEMIC", weight: weights.repoTiers.ACADEMIC };
  }

  return { tier: "COMMUNITY", weight: weights.repoTiers.COMMUNITY };
}

export function mergeScoringWeights(partial?: Partial<ScoringWeights> | null): ScoringWeights {
  if (!partial) return DEFAULT_SCORING_WEIGHTS;
  const partialMultiRepo = partial.multiRepo as Partial<MultiRepoConfig> | undefined;
  return {
    basePoints: { ...DEFAULT_SCORING_WEIGHTS.basePoints, ...partial.basePoints },
    repoTiers: { ...DEFAULT_SCORING_WEIGHTS.repoTiers, ...partial.repoTiers },
    qualityRules: { ...DEFAULT_SCORING_WEIGHTS.qualityRules, ...partial.qualityRules },
    antiGaming: { ...DEFAULT_SCORING_WEIGHTS.antiGaming, ...partial.antiGaming },
    multiRepo: {
      ...DEFAULT_SCORING_WEIGHTS.multiRepo,
      ...partialMultiRepo,
      tierCredits: {
        ...DEFAULT_SCORING_WEIGHTS.multiRepo.tierCredits,
        ...partialMultiRepo?.tierCredits,
      },
      tiers:
        Array.isArray(partialMultiRepo?.tiers) && partialMultiRepo.tiers.length > 0
          ? partialMultiRepo.tiers
          : DEFAULT_SCORING_WEIGHTS.multiRepo.tiers,
    },
  };
}
