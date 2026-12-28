import type { EventType } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  DEFAULT_SCORING_WEIGHTS,
  mergeScoringWeights,
  type ScoringWeights,
} from "./config";
import {
  scoreContributionEvent,
  type IssueTriageActionKind,
  type QualityRuleHit,
} from "./engine";
import { hasLinkedIssueReference, hasNoIssueLabel } from "./filter";

export async function getActiveScoringWeights(): Promise<ScoringWeights> {
  try {
    const config = await prisma.scoringConfig.findUnique({
      where: { id: "default" },
    });
    if (!config) return DEFAULT_SCORING_WEIGHTS;
    return mergeScoringWeights(config.weights as Partial<ScoringWeights>);
  } catch {
    return DEFAULT_SCORING_WEIGHTS;
  }
}

export async function recalculateAllScores(updatedBy?: string): Promise<{
  eventsRecalculated: number;
}> {
  const weights = await getActiveScoringWeights();

  const repos = await prisma.repository.findMany({
    select: { id: true, tier: true, tierWeight: true },
  });
  const repoWeightMap = new Map<string, number>();
  for (const repo of repos) {
    const effectiveWeight = weights.repoTiers[repo.tier] ?? repo.tierWeight;
    repoWeightMap.set(repo.id, effectiveWeight);
    if (effectiveWeight !== repo.tierWeight) {
      await prisma.repository.update({
        where: { id: repo.id },
        data: { tierWeight: effectiveWeight },
      });
    }
  }

  const allEvents = await prisma.contributionEvent.findMany({
    orderBy: { occurredAt: "asc" },
  });

  // Remove any legacy PR_OPENED records that were superseded by a PR_MERGED record for the same PR
  const mergedPrPrefixes = new Set<string>();
  for (const ev of allEvents) {
    if (ev.type === "PR_MERGED" && ev.externalId.endsWith(":PR_MERGED")) {
      mergedPrPrefixes.add(ev.externalId.slice(0, -":PR_MERGED".length));
    }
  }
  const duplicateOpenedIds: string[] = [];
  const events = allEvents.filter((ev) => {
    if (ev.type === "PR_OPENED" && ev.externalId.endsWith(":PR_OPENED")) {
      const prefix = ev.externalId.slice(0, -":PR_OPENED".length);
      if (mergedPrPrefixes.has(prefix)) {
        duplicateOpenedIds.push(ev.id);
        return false;
      }
    }
    return true;
  });

  if (duplicateOpenedIds.length > 0) {
    await prisma.contributionEvent.deleteMany({
      where: { id: { in: duplicateOpenedIds } },
    });
  }

  // Track per-contributor per-day per-event-type counts, low-value commit counts, and per-PR review quality floor
  const dailyCounts = new Map<string, number>();
  const dailyLowValueCommitCounts = new Map<string, number>();
  const prReviewTracker = new Map<string, { maxQuality: number; count: number }>();
  const batchUpdates: Array<{
    id: string;
    basePoints: number;
    qualityMultiplier: number;
    repoTierWeight: number;
    antiGamingFactor: number;
    finalScore: number;
    qualityBreakdown: QualityRuleHit[];
  }> = [];

  for (const ev of events) {
    const dayIso = ev.occurredAt.toISOString().slice(0, 10);
    const dayKey = `${ev.contributorId}:${ev.type}:${dayIso}`;
    const priorCount = dailyCounts.get(dayKey) ?? 0;
    dailyCounts.set(dayKey, priorCount + 1);

    let priorLowValueCommits = 0;
    if (
      ev.type === "COMMIT" &&
      ev.meaningfulLines < weights.antiGaming.lowValueCommitMaxLines
    ) {
      const lowKey = `${ev.contributorId}:${dayIso}`;
      priorLowValueCommits = dailyLowValueCommitCounts.get(lowKey) ?? 0;
      dailyLowValueCommitCounts.set(lowKey, priorLowValueCommits + 1);
    }

    const meta = (ev.metadata ?? {}) as Record<string, unknown>;
    const repoTierWeight = repoWeightMap.get(ev.repositoryId) ?? ev.repoTierWeight;
    const labels = Array.isArray(meta.labels)
      ? (meta.labels as unknown[]).filter((l): l is string => typeof l === "string")
      : [];
    const noIssueLabel = Boolean(meta.hasNoIssueLabel) || hasNoIssueLabel(labels);
    const isSelfReview = Boolean(meta.isSelfReview);

    let prReviewKey: string | null = null;
    let priorPrReview: { maxQuality: number; count: number } | undefined;
    if (ev.type === "CODE_REVIEW" && !isSelfReview) {
      const metaPrNumber =
        typeof meta.prNumber === "number" ? meta.prNumber : null;
      const extMatch =
        metaPrNumber === null
          ? /^review:\d+:(\d+):/.exec(ev.externalId)
          : null;
      const prNumber =
        metaPrNumber ?? (extMatch ? Number(extMatch[1]) : null);
      if (prNumber !== null && Number.isFinite(prNumber)) {
        prReviewKey = `${ev.contributorId}:${ev.repositoryId}:${prNumber}`;
        priorPrReview = prReviewTracker.get(prReviewKey);
      }
    }

    const issueTitleLen =
      typeof meta.issueTitleLength === "number"
        ? meta.issueTitleLength
        : ev.title.replace(/^Issue #\d+:\s*/i, "").trim().length;

    const scored = scoreContributionEvent(
      {
        type: ev.type as EventType,
        repoTierWeight,
        meaningfulLines: ev.meaningfulLines,
        changedFiles: ev.changedFiles,
        hasLinkedIssue: ev.hasLinkedIssue,
        hasNoIssueLabel: noIssueLabel,
        ciPassed: ev.ciPassed,
        hasTests: ev.hasTests,
        prBodyLength: typeof meta.prBodyLength === "number" ? meta.prBodyLength : 0,
        reviewCommentsCount: ev.reviewCommentsCount,
        reviewState: ev.reviewState,
        reviewBodyLength: ev.reviewBodyLength,
        reviewHasStructuredFeedback: Boolean(meta.reviewHasStructuredFeedback),
        ledToChanges: ev.ledToChanges,
        isSelfReview,
        priorPrReviewQuality: priorPrReview?.maxQuality ?? null,
        priorPrReviewCount: priorPrReview?.count ?? 0,
        isConventionalCommit: ev.isConventionalCommit,
        commitHasBody: Boolean(meta.commitHasBody),
        commitHasLinkedIssue:
          Boolean(meta.commitHasLinkedIssue) || hasLinkedIssueReference(ev.title),
        issueBodyLength: typeof meta.issueBodyLength === "number" ? meta.issueBodyLength : 0,
        issueTitleLength: issueTitleLen,
        issueHasLabels: labels.length > 0 || Boolean(meta.issueHasLabels),
        isStructuredIssue: Boolean(meta.isStructuredIssue),
        triageBodyLength:
          typeof meta.triageBodyLength === "number" ? meta.triageBodyLength : 0,
        triageActionKind:
          (meta.triageActionKind as IssueTriageActionKind | undefined) ?? "close",
        sameDayPriorCount: priorCount,
        sameDayLowValueCommitCount: priorLowValueCommits,
      },
      weights
    );

    if (prReviewKey) {
      prReviewTracker.set(prReviewKey, {
        maxQuality: Math.max(priorPrReview?.maxQuality ?? 0, scored.qualityMultiplier),
        count: (priorPrReview?.count ?? 0) + 1,
      });
    }

    batchUpdates.push({
      id: ev.id,
      ...scored,
    });
  }

  // Apply updates in chunks of 100 within transactions
  const chunkSize = 100;
  for (let i = 0; i < batchUpdates.length; i += chunkSize) {
    const chunk = batchUpdates.slice(i, i + chunkSize);
    await prisma.$transaction(
      chunk.map((item) =>
        prisma.contributionEvent.update({
          where: { id: item.id },
          data: {
            basePoints: item.basePoints,
            qualityMultiplier: item.qualityMultiplier,
            repoTierWeight: item.repoTierWeight,
            antiGamingFactor: item.antiGamingFactor,
            finalScore: item.finalScore,
            qualityBreakdown: JSON.parse(JSON.stringify(item.qualityBreakdown)),
          },
        })
      )
    );
  }

  await prisma.syncLog.create({
    data: {
      source: "recalculate",
      status: "SUCCESS",
      eventsProcessed: batchUpdates.length,
      reposProcessed: repos.length,
      message: updatedBy
        ? `Recalculated ${batchUpdates.length} events (triggered by ${updatedBy})`
        : `Recalculated ${batchUpdates.length} events`,
      finishedAt: new Date(),
    },
  });

  return { eventsRecalculated: batchUpdates.length };
}
