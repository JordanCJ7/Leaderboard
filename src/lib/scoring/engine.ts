import type { EventType } from "@prisma/client";
import { DEFAULT_SCORING_WEIGHTS, type ScoringWeights } from "./config";

export interface QualityRuleHit {
  code: string;
  label: string;
  delta: number;
  kind: "bonus" | "penalty" | "neutral";
}

export type IssueTriageActionKind =
  | "close"
  | "pr_close"
  | "label"
  | "assign"
  | "comment";

export interface ScoreEventInput {
  type: EventType;
  repoTierWeight: number;
  meaningfulLines?: number;
  changedFiles?: number;
  hasLinkedIssue?: boolean;
  hasNoIssueLabel?: boolean;
  ciPassed?: boolean | null;
  hasTests?: boolean;
  prBodyLength?: number;
  reviewCommentsCount?: number;
  reviewState?: string | null;
  reviewBodyLength?: number;
  reviewHasStructuredFeedback?: boolean;
  ledToChanges?: boolean;
  isSelfReview?: boolean;
  priorPrReviewQuality?: number | null;
  priorPrReviewCount?: number;
  isConventionalCommit?: boolean;
  commitHasBody?: boolean;
  commitHasLinkedIssue?: boolean;
  issueBodyLength?: number;
  issueTitleLength?: number;
  issueHasLabels?: boolean;
  isStructuredIssue?: boolean;
  triageBodyLength?: number;
  triageActionKind?: IssueTriageActionKind;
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
      const excess =
        priorLowValue - weights.antiGaming.dailyLowValueCommitLimit + 1;
      const decayed = Math.pow(
        weights.antiGaming.lowValueCommitDecayFactor,
        excess
      );
      const lowValueFactor = Math.max(
        weights.antiGaming.minLowValueCommitFactor,
        Number(decayed.toFixed(2))
      );
      return Math.min(generalFactor, lowValueFactor);
    }
  }

  return generalFactor;
}

function scorePrHygieneRules(
  input: ScoreEventInput,
  loc: number,
  qr: ScoringWeights["qualityRules"],
  rules: QualityRuleHit[]
): number {
  let delta = 0;

  if (input.ciPassed === true) {
    delta += qr.prCiPassed;
    rules.push({
      code: "CI_PASSED",
      label: "CI checks passed",
      delta: qr.prCiPassed,
      kind: "bonus",
    });
  } else if (input.ciPassed === false) {
    delta += qr.prCiFailed;
    rules.push({
      code: "CI_FAILED",
      label: "CI checks failed",
      delta: qr.prCiFailed,
      kind: "penalty",
    });
  }

  if (input.hasTests) {
    delta += qr.prHasTests;
    rules.push({
      code: "TESTS_INCLUDED",
      label: "Includes tests",
      delta: qr.prHasTests,
      kind: "bonus",
    });
  }

  if (input.hasLinkedIssue) {
    delta += qr.prLinkedIssue;
    rules.push({
      code: "LINKED_ISSUE",
      label: "Links to tracked issue",
      delta: qr.prLinkedIssue,
      kind: "bonus",
    });
  } else if (input.hasNoIssueLabel) {
    delta += qr.prLinkedIssue;
    rules.push({
      code: "NO_ISSUE_LABEL",
      label: "Maintainer PR exempt from issue (no-issue label)",
      delta: qr.prLinkedIssue,
      kind: "bonus",
    });
  }

  if (loc > 1500) {
    delta += qr.prOversizedPenalty;
    rules.push({
      code: "OVERSIZED_PR",
      label: "Oversized PR (>1,500 lines)",
      delta: qr.prOversizedPenalty,
      kind: "penalty",
    });
  } else if (loc === 0) {
    delta += qr.prNoMeaningfulLinesPenalty;
    rules.push({
      code: "NO_SOURCE_DIFF",
      label: "No meaningful source diff (assets/lockfiles only)",
      delta: qr.prNoMeaningfulLinesPenalty,
      kind: "penalty",
    });
  } else if (loc <= 800) {
    delta += qr.prFocusedScopeBonus;
    rules.push({
      code: "FOCUSED_SCOPE",
      label: "Focused, reviewable PR scope (≤800 meaningful lines)",
      delta: qr.prFocusedScopeBonus,
      kind: "bonus",
    });
  }

  return delta;
}

export function scoreContributionEvent(
  input: ScoreEventInput,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS
): ScoreResult {
  const rules: QualityRuleHit[] = [];
  let basePoints = 0;
  let multiplierDelta = 0;
  let qualityFloor: number | null = null;

  const { basePoints: bp, qualityRules: qr } = weights;

  switch (input.type) {
    case "PR_MERGED": {
      const loc = Math.max(0, input.meaningfulLines ?? 0);
      const locBonus = Math.min(
        bp.PR_MERGED_LOC_BONUS_CAP,
        Math.round(Math.log2(1 + loc) * bp.PR_MERGED_LOC_LOG_SCALE)
      );
      const bodyLen = input.prBodyLength ?? 0;
      const bodyBonus =
        bodyLen >= 250
          ? bp.PR_BODY_COMPREHENSIVE_BONUS
          : bodyLen >= 80
            ? bp.PR_BODY_DETAILED_BONUS
            : 0;
      basePoints = bp.PR_MERGED + locBonus + bodyBonus;

      multiplierDelta += scorePrHygieneRules(input, loc, qr, rules);
      break;
    }

    case "PR_OPENED": {
      const loc = Math.max(0, input.meaningfulLines ?? 0);
      const bodyLen = input.prBodyLength ?? 0;
      const bodyBonus = bodyLen >= 250 ? 2 : bodyLen >= 80 ? 1 : 0;
      basePoints = bp.PR_OPENED + bodyBonus;

      multiplierDelta += scorePrHygieneRules(input, loc, qr, rules);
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
      const hasPriorReviewOnPr =
        typeof input.priorPrReviewQuality === "number" &&
        input.priorPrReviewQuality > 0;
      const isMinimalRound =
        inlineComments === 0 &&
        bodyLen < 15 &&
        (input.reviewState === "APPROVED" || input.reviewState === "COMMENTED");

      if (isMinimalRound && !hasPriorReviewOnPr) {
        // Standalone zero-substance review with no prior substantive review on this PR
        basePoints = bp.CODE_REVIEW_SHALLOW;
        multiplierDelta += qr.reviewShallowPenalty;
        rules.push({
          code: "SHALLOW_REVIEW",
          label: "Low-substance review (no inline comments / <15 chars)",
          delta: qr.reviewShallowPenalty,
          kind: "penalty",
        });
      } else if (isMinimalRound && hasPriorReviewOnPr) {
        // Follow-up verification/approval on an already-reviewed PR:
        // award follow-up points (capped after 2 prior rounds to stop approval spam) and preserve/improve quality
        const priorRounds = input.priorPrReviewCount ?? 1;
        basePoints = priorRounds >= 2 ? 0 : bp.CODE_REVIEW_SHALLOW;
        qualityFloor = input.priorPrReviewQuality ?? null;

        if (input.reviewState === "APPROVED") {
          const prior = input.priorPrReviewQuality ?? 1.0;
          const boostedFloor = Math.min(
            qr.maxMultiplier,
            Number((prior + qr.reviewConstructiveBonus).toFixed(2))
          );
          if (boostedFloor > prior) {
            qualityFloor = boostedFloor;
            rules.push({
              code: "REVIEW_LOOP_COMPLETED",
              label: "Follow-up approval completed review cycle",
              delta: qr.reviewConstructiveBonus,
              kind: "bonus",
            });
          } else {
            rules.push({
              code: "PR_QUALITY_PRESERVED",
              label: `Preserved prior PR review quality (${prior.toFixed(2)}x)`,
              delta: 0,
              kind: "neutral",
            });
          }
        } else {
          rules.push({
            code: "PR_QUALITY_PRESERVED",
            label: `Preserved prior PR review quality (${(input.priorPrReviewQuality ?? 1.0).toFixed(2)}x)`,
            delta: 0,
            kind: "neutral",
          });
        }
      } else {
        // Substantive review: context depth & inline volume determine Base Points (5–25 range)
        if (inlineComments >= 7 || (inlineComments >= 4 && bodyLen >= 250)) {
          basePoints = bp.CODE_REVIEW_COMPREHENSIVE;
        } else if (inlineComments >= 4 || bodyLen >= 250) {
          basePoints = bp.CODE_REVIEW_DEEP;
        } else if (inlineComments >= 2 || bodyLen >= 80) {
          basePoints = bp.CODE_REVIEW_DETAILED;
        } else {
          basePoints = bp.CODE_REVIEW_SUBSTANTIVE;
        }

        if (hasPriorReviewOnPr) {
          qualityFloor = input.priorPrReviewQuality ?? null;
        }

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
            label: "Feedback requested code changes",
            delta: qr.reviewLedToChangesBonus,
            kind: "bonus",
          });
        }

        const isConstructive =
          Boolean(input.reviewHasStructuredFeedback) ||
          (hasPriorReviewOnPr && input.reviewState === "APPROVED") ||
          (inlineComments >= 1 && bodyLen >= 15);

        if (isConstructive) {
          multiplierDelta += qr.reviewConstructiveBonus;
          rules.push({
            code:
              hasPriorReviewOnPr && input.reviewState === "APPROVED"
                ? "REVIEW_LOOP_COMPLETED"
                : "CONSTRUCTIVE_REVIEW",
            label:
              hasPriorReviewOnPr && input.reviewState === "APPROVED"
                ? "Completed review cycle with actionable feedback"
                : "Structured, actionable review feedback",
            delta: qr.reviewConstructiveBonus,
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
      const bodyBonus = input.commitHasBody ? bp.COMMIT_BODY_BONUS : 0;

      // Diff size & commit body context determine Base Points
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
        // Small surgical bugfixes get modest base points, NOT a quality penalty
        basePoints = bp.COMMIT_TRIVIAL + bodyBonus;
      } else if (loc >= 150) {
        basePoints = bp.COMMIT + bp.COMMIT_MAJOR_BONUS + bodyBonus;
        if (loc > 1500) {
          multiplierDelta += qr.commitOversizedPenalty;
          rules.push({
            code: "OVERSIZED_COMMIT",
            label: "Oversized bulk commit (>1,500 meaningful lines)",
            delta: qr.commitOversizedPenalty,
            kind: "penalty",
          });
        }
      } else if (loc >= 40) {
        basePoints = bp.COMMIT + bp.COMMIT_SUBSTANTIVE_BONUS + bodyBonus;
      } else {
        basePoints = bp.COMMIT + bodyBonus;
      }

      // Pure engineering hygiene drives Quality Multiplier (0.50x – 1.50x)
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

      if ((loc > 0 && loc <= 500) || Boolean(input.commitHasLinkedIssue)) {
        multiplierDelta += qr.commitCleanScopeBonus;
        rules.push({
          code: "CLEAN_COMMIT_SCOPE",
          label: input.commitHasLinkedIssue
            ? "Clean commit linked to tracked issue"
            : "Focused, atomic source commit (≤500 lines)",
          delta: qr.commitCleanScopeBonus,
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
      const titleLen = input.issueTitleLength ?? 20;

      // Context length determines Base Points (5–15 range)
      if (bodyLen >= 250) {
        basePoints = bp.ISSUE_OPENED_COMPREHENSIVE;
      } else if (bodyLen >= 60) {
        basePoints = bp.ISSUE_OPENED_DETAILED;
      } else {
        basePoints = bp.ISSUE_OPENED_MINIMAL;
      }

      // Engineering hygiene determines Quality Multiplier (0.50x – 1.50x)
      if (input.isStructuredIssue) {
        multiplierDelta += qr.issueStructuredBonus;
        rules.push({
          code: "STRUCTURED_ISSUE",
          label: "Well-structured Markdown issue report",
          delta: qr.issueStructuredBonus,
          kind: "bonus",
        });
      } else if (bodyLen < 20) {
        multiplierDelta += qr.issueMinimalPenalty;
        rules.push({
          code: "MINIMAL_ISSUE",
          label: "Empty or ultra-short issue description (<20 chars)",
          delta: qr.issueMinimalPenalty,
          kind: "penalty",
        });
      }

      if (input.issueHasLabels) {
        multiplierDelta += qr.issueLabeledBonus;
        rules.push({
          code: "LABELED_ISSUE",
          label: "Properly categorized with labels",
          delta: qr.issueLabeledBonus,
          kind: "bonus",
        });
      }

      if (titleLen >= 15) {
        multiplierDelta += qr.issueActionableTitleBonus;
        rules.push({
          code: "ACTIONABLE_TITLE",
          label: "Clear, actionable issue title",
          delta: qr.issueActionableTitleBonus,
          kind: "bonus",
        });
      } else if (!input.issueHasLabels && titleLen < 10) {
        multiplierDelta += qr.issueVagueTitlePenalty;
        rules.push({
          code: "VAGUE_ISSUE_TITLE",
          label: "Vague unlabeled issue title (<10 chars)",
          delta: qr.issueVagueTitlePenalty,
          kind: "penalty",
        });
      }
      break;
    }

    case "ISSUE_TRIAGED": {
      // Option B: Points-only for maintainer triage & issue comments
      // Always awards fair points (5–15) while excluded from Issue Quality and Overall Quality averages
      const triageLen = input.triageBodyLength ?? 0;

      if (input.triageActionKind === "comment") {
        basePoints =
          triageLen >= 250
            ? bp.ISSUE_TRIAGED_COMPREHENSIVE
            : triageLen >= 120
              ? bp.ISSUE_TRIAGED_DETAILED
              : bp.ISSUE_COMMENT;
        rules.push({
          code: "ISSUE_COMMENT",
          label: "Issue discussion & diagnostic comment (points-only)",
          delta: 0,
          kind: "neutral",
        });
      } else {
        basePoints =
          triageLen >= 250
            ? bp.ISSUE_TRIAGED_COMPREHENSIVE
            : triageLen >= 80
              ? bp.ISSUE_TRIAGED_DETAILED
              : bp.ISSUE_TRIAGED;
        const actionLabels: Record<IssueTriageActionKind, string> = {
          close: "Maintainer issue closure & triage (points-only)",
          pr_close: "Maintainer issue closed via PR merge (points-only)",
          label: "Maintainer issue labeling & triage (points-only)",
          assign: "Maintainer issue assignment & triage (points-only)",
          comment: "Issue discussion & diagnostic comment (points-only)",
        };
        rules.push({
          code: "ISSUE_MAINTENANCE",
          label:
            actionLabels[input.triageActionKind ?? "close"] ??
            "Repository issue triage & closure (points-only)",
          delta: 0,
          kind: "neutral",
        });
      }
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
  let qualityMultiplier = Number(
    Math.min(qr.maxMultiplier, Math.max(qr.minMultiplier, unclamped)).toFixed(2)
  );

  // Enforce monotonic non-decreasing quality floor for follow-up reviews on the same PR
  if (qualityFloor !== null && qualityFloor > qualityMultiplier) {
    const clampedFloor = Number(
      Math.min(
        qr.maxMultiplier,
        Math.max(qr.minMultiplier, qualityFloor)
      ).toFixed(2)
    );
    if (
      clampedFloor > qualityMultiplier &&
      !rules.some(
        (r) =>
          r.code === "PR_QUALITY_PRESERVED" ||
          r.code === "REVIEW_LOOP_COMPLETED"
      )
    ) {
      rules.push({
        code: "PR_QUALITY_PRESERVED",
        label: `Preserved prior PR review quality (${clampedFloor.toFixed(2)}x)`,
        delta: 0,
        kind: "neutral",
      });
    }
    qualityMultiplier = clampedFloor;
  }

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
    (
      basePoints *
      qualityMultiplier *
      input.repoTierWeight *
      antiGamingFactor
    ).toFixed(2)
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
