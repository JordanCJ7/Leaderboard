import type { EventType } from "@prisma/client";
import { DEFAULT_SCORING_WEIGHTS, type ScoringWeights } from "./config";

export interface QualityRuleHit {
  code: string;
  label: string;
  delta: number;
  kind: "bonus" | "penalty" | "neutral";
}

export interface ScoreEventInput {
  type: EventType;
  repoTierWeight: number;
  meaningfulLines?: number;
  changedFiles?: number;
  hasLinkedIssue?: boolean;
  ciPassed?: boolean | null;
  hasTests?: boolean;
  prBodyLength?: number;
  reviewCommentsCount?: number;
  reviewState?: string | null;
  reviewBodyLength?: number;
  ledToChanges?: boolean;
  isSelfReview?: boolean;
  isConventionalCommit?: boolean;
  issueBodyLength?: number;
  isStructuredIssue?: boolean;
  sameDayPriorCount?: number;
  sameDayLowValueCommitCount?: number;
}

export interface ScoreResult {
  basePoints: number;
  qualityMultiplier: number;
  repoTierWeight: number;
  antiGamingFactor: number;
  finalScore: number;
  qualityBreakdown: QualityRuleHit[];
}

export function computeAntiGamingFactor(
  type: EventType,
  sameDayPriorCount: number,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
  commitContext?: {
    meaningfulLines?: number;
    sameDayLowValueCommitCount?: number;
  }
): number {
  let limit = Infinity;
  if (type === "COMMIT") {
    limit = weights.antiGaming.dailyCommitFullCreditLimit;
  } else if (type === "ISSUE_OPENED" || type === "ISSUE_TRIAGED") {
    limit = weights.antiGaming.dailyIssueCommentFullCreditLimit;
  } else if (type === "CODE_REVIEW") {
    limit = weights.antiGaming.dailyReviewFullCreditLimit;
  }

  let generalFactor = 1.0;
  if (sameDayPriorCount >= limit) {
    const excess = sameDayPriorCount - limit + 1;
    const decayed = Math.pow(weights.antiGaming.diminishingStepFactor, excess);
    generalFactor = Math.max(
      weights.antiGaming.minAntiGamingFactor,
      Number(decayed.toFixed(2))
    );
  }

  if (
    type === "COMMIT" &&
    commitContext?.meaningfulLines !== undefined &&
    commitContext.meaningfulLines < weights.antiGaming.lowValueCommitMaxLines
  ) {
    const priorLowValue = commitContext.sameDayLowValueCommitCount ?? 0;
    if (priorLowValue >= weights.antiGaming.dailyLowValueCommitLimit) {
      const excess = priorLowValue - weights.antiGaming.dailyLowValueCommitLimit + 1;
      const decayed = Math.pow(weights.antiGaming.lowValueCommitDecayFactor, excess);
      const lowValueFactor = Math.max(
        weights.antiGaming.minLowValueCommitFactor,
        Number(decayed.toFixed(2))
      );
      return Math.min(generalFactor, lowValueFactor);
    }
  }

  return generalFactor;
}

export function scoreContributionEvent(
  input: ScoreEventInput,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): ScoreResult {
  const rules: QualityRuleHit[] = [];
  let basePoints = 0;
  let multiplierDelta = 0;

  const { basePoints: bp, qualityRules: qr } = weights;

  switch (input.type) {
    case "PR_MERGED": {
      const loc = Math.max(0, input.meaningfulLines ?? 0);
      const locBonus = Math.min(
        bp.PR_MERGED_LOC_BONUS_CAP,
        Math.round(Math.log2(1 + loc) * bp.PR_MERGED_LOC_LOG_SCALE)
      );
      basePoints = bp.PR_MERGED + locBonus;

      if (input.ciPassed === true) {
        multiplierDelta += qr.prCiPassed;
        rules.push({
          code: "CI_PASSED",
          label: "CI checks passed",
          delta: qr.prCiPassed,
          kind: "bonus",
        });
      } else if (input.ciPassed === false) {
        multiplierDelta += qr.prCiFailed;
        rules.push({
          code: "CI_FAILED",
          label: "CI checks failed",
          delta: qr.prCiFailed,
          kind: "penalty",
        });
      }

      if (input.hasTests) {
        multiplierDelta += qr.prHasTests;
        rules.push({
          code: "TESTS_INCLUDED",
          label: "Includes tests",
          delta: qr.prHasTests,
          kind: "bonus",
        });
      }

      if (input.hasLinkedIssue) {
        multiplierDelta += qr.prLinkedIssue;
        rules.push({
          code: "LINKED_ISSUE",
          label: "Links to tracked issue",
          delta: qr.prLinkedIssue,
          kind: "bonus",
        });
      }

      if ((input.prBodyLength ?? 0) >= 80) {
        multiplierDelta += qr.prClearDescription;
        rules.push({
          code: "PR_DESCRIPTION",
          label: "Clear PR description",
          delta: qr.prClearDescription,
          kind: "bonus",
        });
      }

      if (loc > 1500) {
        multiplierDelta += qr.prOversizedPenalty;
        rules.push({
          code: "OVERSIZED_PR",
          label: "Oversized PR (>1,500 lines)",
          delta: qr.prOversizedPenalty,
          kind: "penalty",
        });
      } else if (loc === 0) {
        multiplierDelta += qr.prNoMeaningfulLinesPenalty;
        rules.push({
          code: "NO_SOURCE_DIFF",
          label: "No meaningful source diff (assets/lockfiles only)",
          delta: qr.prNoMeaningfulLinesPenalty,
          kind: "penalty",
        });
      }
      break;
    }

    case "PR_OPENED": {
      basePoints = bp.PR_OPENED;
      if (input.hasLinkedIssue) {
        multiplierDelta += qr.prLinkedIssue;
        rules.push({
          code: "LINKED_ISSUE",
          label: "Links to tracked issue",
          delta: qr.prLinkedIssue,
          kind: "bonus",
        });
      }
      if ((input.prBodyLength ?? 0) >= 80) {
        multiplierDelta += qr.prClearDescription;
        rules.push({
          code: "PR_DESCRIPTION",
          label: "Clear PR description",
          delta: qr.prClearDescription,
          kind: "bonus",
        });
      }
      break;
    }

    case "CODE_REVIEW": {
      if (input.isSelfReview) {
        return {
          basePoints: 0,
          qualityMultiplier: 1.0,
          repoTierWeight: input.repoTierWeight,
          antiGamingFactor: 0,
          finalScore: 0,
          qualityBreakdown: [
            {
              code: "SELF_REVIEW",
              label: "Self-review excluded",
              delta: 0,
              kind: "penalty",
            },
          ],
        };
      }

      const inlineComments = input.reviewCommentsCount ?? 0;
      const bodyLen = input.reviewBodyLength ?? 0;
      const isShallow =
        inlineComments === 0 &&
        bodyLen < 15 &&
        (input.reviewState === "APPROVED" || input.reviewState === "COMMENTED");

      if (isShallow) {
        basePoints = bp.CODE_REVIEW_SHALLOW;
        multiplierDelta += qr.reviewShallowPenalty;
        rules.push({
          code: "SHALLOW_REVIEW",
          label: "Low-substance review (no inline comments / <15 chars)",
          delta: qr.reviewShallowPenalty,
          kind: "penalty",
        });
      } else {
        basePoints = bp.CODE_REVIEW_SUBSTANTIVE;

        if (inlineComments >= 2) {
          multiplierDelta += qr.reviewInlineCommentsBonus;
          rules.push({
            code: "INLINE_COMMENTS",
            label: `${inlineComments} inline code comments`,
            delta: qr.reviewInlineCommentsBonus,
            kind: "bonus",
          });
        }

        if (input.ledToChanges) {
          multiplierDelta += qr.reviewLedToChangesBonus;
          rules.push({
            code: "LED_TO_CHANGES",
            label: "Feedback resulted in code changes",
            delta: qr.reviewLedToChangesBonus,
            kind: "bonus",
          });
        }

        if (bodyLen >= 80) {
          multiplierDelta += qr.reviewDetailedBodyBonus;
          rules.push({
            code: "DETAILED_REVIEW",
            label: "Detailed review summary",
            delta: qr.reviewDetailedBodyBonus,
            kind: "bonus",
          });
        }
      }
      break;
    }

    case "COMMIT": {
      const loc = Math.max(0, input.meaningfulLines ?? 0);
      const lowThreshold = weights.antiGaming.lowValueCommitMaxLines;
      const isLowValue = loc < lowThreshold;

      if (loc === 0) {
        basePoints = Math.min(bp.COMMIT_TRIVIAL, 1);
        multiplierDelta += qr.commitEmptyDiffPenalty;
        rules.push({
          code: "NO_SOURCE_DIFF",
          label: "Zero meaningful source diff (assets/lockfiles only)",
          delta: qr.commitEmptyDiffPenalty,
          kind: "penalty",
        });
      } else if (isLowValue) {
        basePoints = bp.COMMIT_TRIVIAL;
        multiplierDelta += qr.commitLowValuePenalty;
        rules.push({
          code: "LOW_VALUE_COMMIT",
          label: `Low-value micro commit (<${lowThreshold} meaningful lines)`,
          delta: qr.commitLowValuePenalty,
          kind: "penalty",
        });
      } else if (loc >= 150) {
        basePoints = bp.COMMIT + bp.COMMIT_MAJOR_BONUS;
        if (loc > 1500) {
          multiplierDelta += qr.commitOversizedPenalty;
          rules.push({
            code: "OVERSIZED_COMMIT",
            label: "Oversized bulk commit (>1,500 meaningful lines)",
            delta: qr.commitOversizedPenalty,
            kind: "penalty",
          });
        } else {
          multiplierDelta += qr.commitSubstantiveValueBonus;
          rules.push({
            code: "MAJOR_COMMIT_VALUE",
            label: "High-value major commit (≥150 meaningful lines)",
            delta: qr.commitSubstantiveValueBonus,
            kind: "bonus",
          });
        }
      } else if (loc >= 40) {
        basePoints = bp.COMMIT + bp.COMMIT_SUBSTANTIVE_BONUS;
        multiplierDelta += qr.commitSubstantiveValueBonus;
        rules.push({
          code: "SUBSTANTIVE_COMMIT_VALUE",
          label: "Substantive commit (40–149 meaningful lines)",
          delta: qr.commitSubstantiveValueBonus,
          kind: "bonus",
        });
      } else {
        basePoints = bp.COMMIT;
      }

      if (input.isConventionalCommit) {
        multiplierDelta += qr.commitConventionalBonus;
        rules.push({
          code: "CONVENTIONAL_COMMIT",
          label: "Conventional Commit message",
          delta: qr.commitConventionalBonus,
          kind: "bonus",
        });
      }

      if (input.hasTests) {
        multiplierDelta += qr.commitHasTestsBonus;
        rules.push({
          code: "TESTS_INCLUDED",
          label: "Includes test changes",
          delta: qr.commitHasTestsBonus,
          kind: "bonus",
        });
      }

      if (
        isLowValue &&
        (input.sameDayLowValueCommitCount ?? 0) >=
          weights.antiGaming.dailyLowValueCommitLimit
      ) {
        multiplierDelta += qr.commitSpamBurstPenalty;
        rules.push({
          code: "LOW_VALUE_COMMIT_SPAM",
          label: `Commit spam protection (> ${weights.antiGaming.dailyLowValueCommitLimit} low-diff commits/day)`,
          delta: qr.commitSpamBurstPenalty,
          kind: "penalty",
        });
      }
      break;
    }

    case "ISSUE_OPENED": {
      const bodyLen = input.issueBodyLength ?? 0;
      basePoints = bodyLen >= 60 ? bp.ISSUE_OPENED_DETAILED : bp.ISSUE_OPENED_MINIMAL;
      if (input.isStructuredIssue) {
        multiplierDelta += qr.issueStructuredBonus;
        rules.push({
          code: "STRUCTURED_ISSUE",
          label: "Well-structured issue report",
          delta: qr.issueStructuredBonus,
          kind: "bonus",
        });
      } else if (bodyLen < 60) {
        rules.push({
          code: "MINIMAL_ISSUE",
          label: "Short issue description (<60 chars)",
          delta: 0,
          kind: "neutral",
        });
      }
      break;
    }

    case "ISSUE_TRIAGED": {
      basePoints = bp.ISSUE_TRIAGED;
      rules.push({
        code: "ISSUE_MAINTENANCE",
        label: "Repository issue triage & closure",
        delta: 0,
        kind: "neutral",
      });
      break;
    }
  }

  if (rules.length === 0) {
    rules.push({
      code: "BASELINE_QUALITY",
      label: "Standard engineering hygiene",
      delta: 0,
      kind: "neutral",
    });
  }

  const unclamped = 1.0 + multiplierDelta;
  const qualityMultiplier = Number(
    Math.min(qr.maxMultiplier, Math.max(qr.minMultiplier, unclamped)).toFixed(2)
  );

  const antiGamingFactor = computeAntiGamingFactor(
    input.type,
    input.sameDayPriorCount ?? 0,
    weights,
    input.type === "COMMIT"
      ? {
          meaningfulLines: Math.max(0, input.meaningfulLines ?? 0),
          sameDayLowValueCommitCount: input.sameDayLowValueCommitCount ?? 0,
        }
      : undefined
  );

  if (antiGamingFactor < 1.0) {
    rules.push({
      code: "DAILY_CAP_DECAY",
      label: `Daily diminishing return applied (${antiGamingFactor}x)`,
      delta: 0,
      kind: "penalty",
    });
  }

  const finalScore = Number(
    (basePoints * qualityMultiplier * input.repoTierWeight * antiGamingFactor).toFixed(2)
  );

  return {
    basePoints,
    qualityMultiplier,
    repoTierWeight: input.repoTierWeight,
    antiGamingFactor,
    finalScore,
    qualityBreakdown: rules,
  };
}
