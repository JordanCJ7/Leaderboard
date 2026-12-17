import type { EventType } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  DEFAULT_SCORING_WEIGHTS,
  mergeScoringWeights,
  type ScoringWeights,
} from "./config";
import { scoreContributionEvent, type QualityRuleHit } from "./engine";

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

  // Track per-contributor per-day per-event-type counts & low-value commit counts for exact anti-gaming recalculation
  const dailyCounts = new Map<string, number>();
  const dailyLowValueCommitCounts = new Map<string, number>();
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

    const scored = scoreContributionEvent(
      {
        type: ev.type as EventType,
        repoTierWeight,
        meaningfulLines: ev.meaningfulLines,
        changedFiles: ev.changedFiles,
        hasLinkedIssue: ev.hasLinkedIssue,
        ciPassed: ev.ciPassed,
        hasTests: ev.hasTests,
        prBodyLength: typeof meta.prBodyLength === "number" ? meta.prBodyLength : 0,
        reviewCommentsCount: ev.reviewCommentsCount,
        reviewState: ev.reviewState,
        reviewBodyLength: ev.reviewBodyLength,
        ledToChanges: ev.ledToChanges,
        isSelfReview: Boolean(meta.isSelfReview),
        isConventionalCommit: ev.isConventionalCommit,
        issueBodyLength: typeof meta.issueBodyLength === "number" ? meta.issueBodyLength : 0,
        isStructuredIssue: Boolean(meta.isStructuredIssue),
        sameDayPriorCount: priorCount,
        sameDayLowValueCommitCount: priorLowValueCommits,
      },
      weights
    );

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
