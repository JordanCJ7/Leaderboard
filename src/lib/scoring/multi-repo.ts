import type { EventType, RepoTier } from "@prisma/client";
import {
  DEFAULT_SCORING_WEIGHTS,
  type MultiRepoConfig,
  type ScoringWeights,
} from "./config";

export type RepoQualificationReason =
  | "SCORE"
  | "MERGED_PRS"
  | "SUBSTANTIVE_REVIEWS";

export interface RepoContributionSnapshot {
  repositoryId: string;
  repositoryName: string;
  isPrivate: boolean;
  tier: RepoTier;
  rawScore: number;
  eventsCount: number;
  prsMerged: number;
  substantiveReviews: number;
}

export interface EvaluatedRepoContribution extends RepoContributionSnapshot {
  qualified: boolean;
  qualificationReasons: RepoQualificationReason[];
  tierCredit: number;
  scoreProgressPct: number;
  sharePct: number;
}

export interface MultiRepoNextTier {
  label: string;
  multiplier: number;
  minCredits: number;
  creditsNeeded: number;
}

export interface MultiRepoBonusResult {
  enabled: boolean;
  totalReposTouched: number;
  qualifiedReposCount: number;
  effectiveRepoCredits: number;
  topRepoShare: number;
  concentrationCapped: boolean;
  uncappedMultiplier: number;
  multiplier: number;
  tierLabel: string;
  rawScore: number;
  bonusPoints: number;
  finalScore: number;
  nextTier: MultiRepoNextTier | null;
  repos: EvaluatedRepoContribution[];
}

export function isSubstantiveReviewEvent(
  ev: {
    type: EventType;
    antiGamingFactor: number;
    basePoints: number;
    reviewCommentsCount?: number;
    reviewBodyLength?: number;
    reviewState?: string | null;
  },
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): boolean {
  if (ev.type !== "CODE_REVIEW") return false;
  if (ev.antiGamingFactor === 0 || ev.basePoints <= 0) return false;

  const isShallow =
    (ev.reviewCommentsCount ?? 0) === 0 &&
    (ev.reviewBodyLength ?? 0) < 15 &&
    (ev.reviewState === "APPROVED" || ev.reviewState === "COMMENTED");

  if (isShallow) return false;
  return ev.basePoints > weights.basePoints.CODE_REVIEW_SHALLOW;
}

export function computeMultiRepoBonus(
  repoSnapshots: RepoContributionSnapshot[],
  rawTotalScore: number,
  config: MultiRepoConfig = DEFAULT_SCORING_WEIGHTS.multiRepo
): MultiRepoBonusResult {
  const safeRawScore = Math.max(0, rawTotalScore);
  const roundedRaw = Number(safeRawScore.toFixed(1));

  const activeRepos = repoSnapshots.filter((repo) => repo.tier !== "EXCLUDED");
  const sortedTiers = [...config.tiers].sort(
    (a, b) => a.minCredits - b.minCredits
  );

  let qualifiedReposCount = 0;
  let effectiveRepoCreditsRaw = 0;
  let maxRepoScore = 0;

  const evaluatedRepos: EvaluatedRepoContribution[] = activeRepos
    .map((repo) => {
      if (repo.rawScore > maxRepoScore) {
        maxRepoScore = repo.rawScore;
      }

      const reasons: RepoQualificationReason[] = [];
      if (
        config.minScorePerRepo > 0 &&
        repo.rawScore >= config.minScorePerRepo
      ) {
        reasons.push("SCORE");
      }
      if (
        config.minMergedPrsPerRepo > 0 &&
        repo.prsMerged >= config.minMergedPrsPerRepo
      ) {
        reasons.push("MERGED_PRS");
      }
      if (
        config.minSubstantiveReviewsPerRepo > 0 &&
        repo.substantiveReviews >= config.minSubstantiveReviewsPerRepo
      ) {
        reasons.push("SUBSTANTIVE_REVIEWS");
      }

      const qualified = reasons.length > 0;
      const tierCredit = qualified ? (config.tierCredits[repo.tier] ?? 1.0) : 0;

      if (qualified) {
        qualifiedReposCount += 1;
        effectiveRepoCreditsRaw += tierCredit;
      }

      const scoreProgressPct =
        config.minScorePerRepo > 0
          ? Math.min(100, Math.round((repo.rawScore / config.minScorePerRepo) * 100))
          : 100;

      const sharePct =
        safeRawScore > 0 ? Math.round((repo.rawScore / safeRawScore) * 100) : 0;

      return {
        ...repo,
        rawScore: Number(repo.rawScore.toFixed(1)),
        qualified,
        qualificationReasons: reasons,
        tierCredit: Number(tierCredit.toFixed(2)),
        scoreProgressPct,
        sharePct,
      };
    })
    .sort((a, b) => b.rawScore - a.rawScore);

  const effectiveRepoCredits = Number(effectiveRepoCreditsRaw.toFixed(2));
  const topRepoShare =
    safeRawScore > 0 ? Number((maxRepoScore / safeRawScore).toFixed(4)) : 0;

  let uncappedMultiplier = 1.0;
  let baseTierLabel =
    qualifiedReposCount <= 1
      ? "Single-Repo Focus"
      : `Focused (${effectiveRepoCredits} credits)`;

  for (const tier of sortedTiers) {
    if (effectiveRepoCredits >= tier.minCredits) {
      uncappedMultiplier = tier.multiplier;
      baseTierLabel = tier.label;
    }
  }

  const nextTierDef = sortedTiers.find(
    (tier) => tier.minCredits > effectiveRepoCredits
  );
  const nextTier: MultiRepoNextTier | null = nextTierDef
    ? {
        label: nextTierDef.label,
        multiplier: nextTierDef.multiplier,
        minCredits: nextTierDef.minCredits,
        creditsNeeded: Number(
          (nextTierDef.minCredits - effectiveRepoCredits).toFixed(2)
        ),
      }
    : null;

  if (!config.enabled || safeRawScore <= 0) {
    return {
      enabled: config.enabled,
      totalReposTouched: activeRepos.length,
      qualifiedReposCount,
      effectiveRepoCredits,
      topRepoShare,
      concentrationCapped: false,
      uncappedMultiplier: 1.0,
      multiplier: 1.0,
      tierLabel: config.enabled ? baseTierLabel : "Multi-Repo Bonus Disabled",
      rawScore: roundedRaw,
      bonusPoints: 0,
      finalScore: roundedRaw,
      nextTier: config.enabled ? nextTier : null,
      repos: evaluatedRepos,
    };
  }

  const concentrationCapped =
    uncappedMultiplier > config.balancedSpreadCapMultiplier &&
    topRepoShare > config.maxSingleRepoShareForHighBonus;

  const multiplier = concentrationCapped
    ? config.balancedSpreadCapMultiplier
    : uncappedMultiplier;

  const tierLabel = concentrationCapped
    ? `${baseTierLabel} · Spread-Capped`
    : baseTierLabel;

  const finalScore = Number((safeRawScore * multiplier).toFixed(1));
  const bonusPoints = Number((finalScore - roundedRaw).toFixed(1));

  return {
    enabled: true,
    totalReposTouched: activeRepos.length,
    qualifiedReposCount,
    effectiveRepoCredits,
    topRepoShare,
    concentrationCapped,
    uncappedMultiplier,
    multiplier,
    tierLabel,
    rawScore: roundedRaw,
    bonusPoints,
    finalScore,
    nextTier,
    repos: evaluatedRepos,
  };
}
