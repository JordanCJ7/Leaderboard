import type { EventType, RepoTier } from "@prisma/client";
import { isDatabaseConfigured, prisma } from "@/lib/db";
import type { QualityRuleHit } from "@/lib/scoring/engine";
import {
  computeMultiRepoBonus,
  isSubstantiveReviewEvent,
  type MultiRepoBonusResult,
  type RepoContributionSnapshot,
} from "@/lib/scoring/multi-repo";
import { maskEventForViewer } from "@/lib/scoring/privacy";
import { getActiveScoringWeights } from "@/lib/scoring/recalculate";

export type TimeRange = "7d" | "30d" | "90d" | "all";
export type LeaderboardTrack =
  | "overall"
  | "builders"
  | "reviewers"
  | "maintainers"
  | "quality"
  | "cross_repo";
export type QualityFactor = "overall" | "pr" | "review" | "commit" | "issue";

export interface FactorQualityBreakdown {
  overall: number;
  pr: number | null;
  review: number | null;
  commit: number | null;
  issue: number | null;
  counts: {
    overall: number;
    pr: number;
    review: number;
    commit: number;
    issue: number;
  };
}

interface QualityAccumulator {
  overallSum: number;
  overallCount: number;
  prSum: number;
  prCount: number;
  reviewSum: number;
  reviewCount: number;
  commitSum: number;
  commitCount: number;
  issueSum: number;
  issueCount: number;
}

function createQualityAccumulator(): QualityAccumulator {
  return {
    overallSum: 0,
    overallCount: 0,
    prSum: 0,
    prCount: 0,
    reviewSum: 0,
    reviewCount: 0,
    commitSum: 0,
    commitCount: 0,
    issueSum: 0,
    issueCount: 0,
  };
}

function recordQualityEvent(
  acc: QualityAccumulator,
  type: EventType,
  qualityMultiplier: number,
  antiGamingFactor: number
) {
  // Exclude self-reviews (antiGamingFactor === 0) and Option B points-only triage/comments from quality averages
  if (type === "CODE_REVIEW" && antiGamingFactor === 0) {
    return;
  }
  if (type === "ISSUE_TRIAGED") {
    return;
  }

  acc.overallSum += qualityMultiplier;
  acc.overallCount += 1;

  if (type === "PR_MERGED" || type === "PR_OPENED") {
    acc.prSum += qualityMultiplier;
    acc.prCount += 1;
  } else if (type === "CODE_REVIEW") {
    acc.reviewSum += qualityMultiplier;
    acc.reviewCount += 1;
  } else if (type === "COMMIT") {
    acc.commitSum += qualityMultiplier;
    acc.commitCount += 1;
  } else if (type === "ISSUE_OPENED" || type === "ISSUE_TRIAGED") {
    acc.issueSum += qualityMultiplier;
    acc.issueCount += 1;
  }
}

function finalizeQualityBreakdown(
  acc: QualityAccumulator
): FactorQualityBreakdown {
  return {
    overall:
      acc.overallCount > 0
        ? Number((acc.overallSum / acc.overallCount).toFixed(2))
        : 1.0,
    pr: acc.prCount > 0 ? Number((acc.prSum / acc.prCount).toFixed(2)) : null,
    review:
      acc.reviewCount > 0
        ? Number((acc.reviewSum / acc.reviewCount).toFixed(2))
        : null,
    commit:
      acc.commitCount > 0
        ? Number((acc.commitSum / acc.commitCount).toFixed(2))
        : null,
    issue:
      acc.issueCount > 0
        ? Number((acc.issueSum / acc.issueCount).toFixed(2))
        : null,
    counts: {
      overall: acc.overallCount,
      pr: acc.prCount,
      review: acc.reviewCount,
      commit: acc.commitCount,
      issue: acc.issueCount,
    },
  };
}

export function getRangeStartDate(range: TimeRange): Date | null {
  if (range === "all") return null;
  const now = new Date();
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  now.setUTCDate(now.getUTCDate() - days);
  return now;
}

export interface LeaderboardEntry {
  rank: number;
  login: string;
  name: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
  orgRole: string | null;
  rawScore: number;
  multiRepoMultiplier: number;
  multiRepoBonusPoints: number;
  qualifiedReposCount: number;
  effectiveRepoCredits: number;
  totalReposCount: number;
  topRepoShare: number;
  multiRepoConcentrationCapped: boolean;
  multiRepoTierLabel: string;
  totalScore: number;
  avgQualityMultiplier: number;
  qualityByFactor: FactorQualityBreakdown;
  eventsCount: number;
  prsMerged: number;
  prsOpened: number;
  reviewsCount: number;
  commitsCount: number;
  issuesCount: number;
  topRepo: string | null;
  privateContributionsCount: number;
}

export interface LeaderboardResponse {
  dbReady: boolean;
  range: TimeRange;
  track: LeaderboardTrack;
  qualityFactor: QualityFactor;
  entries: LeaderboardEntry[];
  summary: {
    totalContributors: number;
    totalScore: number;
    totalEvents: number;
    prsMerged: number;
    reviewsCount: number;
    avgQuality: number;
    lastSyncedAt: string | null;
  };
  charts: {
    dailyActivity: Array<{
      date: string;
      prs: number;
      reviews: number;
      commits: number;
      issues: number;
    }>;
    activityMix: Array<{ name: string; count: number }>;
  };
}

export async function getLeaderboardData(options: {
  range?: TimeRange;
  track?: LeaderboardTrack;
  qualityFactor?: QualityFactor;
  search?: string;
  canViewPrivate: boolean;
}): Promise<LeaderboardResponse> {
  const range = options.range ?? "30d";
  const track = options.track ?? "overall";
  const qualityFactor = options.qualityFactor ?? "overall";
  const search = options.search?.trim().toLowerCase() ?? "";

  if (!isDatabaseConfigured()) {
    return {
      dbReady: false,
      range,
      track,
      qualityFactor,
      entries: [],
      summary: {
        totalContributors: 0,
        totalScore: 0,
        totalEvents: 0,
        prsMerged: 0,
        reviewsCount: 0,
        avgQuality: 1.0,
        lastSyncedAt: null,
      },
      charts: {
        dailyActivity: [],
        activityMix: [],
      },
    };
  }

  try {
    const startDate = getRangeStartDate(range);

    const [events, lastSync, weights] = await Promise.all([
      prisma.contributionEvent.findMany({
        where: {
          ...(startDate ? { occurredAt: { gte: startDate } } : {}),
          contributor: { isBot: false, isExcluded: false },
          repository: { tier: { not: "EXCLUDED" } },
        },
        select: {
          type: true,
          occurredAt: true,
          repositoryId: true,
          basePoints: true,
          finalScore: true,
          qualityMultiplier: true,
          antiGamingFactor: true,
          reviewCommentsCount: true,
          reviewBodyLength: true,
          reviewState: true,
          isPrivateRepo: true,
          contributor: {
            select: {
              login: true,
              name: true,
              avatarUrl: true,
              htmlUrl: true,
              orgRole: true,
            },
          },
          repository: {
            select: {
              id: true,
              name: true,
              isPrivate: true,
              tier: true,
            },
          },
        },
      }),
      prisma.syncLog.findFirst({
        where: { status: "SUCCESS" },
        orderBy: { finishedAt: "desc" },
        select: { finishedAt: true },
      }),
      getActiveScoringWeights(),
    ]);

    const map = new Map<
      string,
      {
        login: string;
        name: string | null;
        avatarUrl: string | null;
        htmlUrl: string | null;
        orgRole: string | null;
        rawScore: number;
        qualityAcc: QualityAccumulator;
        eventsCount: number;
        prsMerged: number;
        prsOpened: number;
        reviewsCount: number;
        commitsCount: number;
        issuesCount: number;
        privateContributionsCount: number;
        repoScores: Map<string, number>;
        repoSnapshots: Map<string, RepoContributionSnapshot>;
      }
    >();

    const orgQualityAcc = createQualityAccumulator();
    const dayBuckets = new Map<
      string,
      { date: string; prs: number; reviews: number; commits: number; issues: number }
    >();
    let totalPrsMerged = 0;
    let totalReviewsCount = 0;
    let totalCommitsCount = 0;
    let totalIssuesCount = 0;

    for (const ev of events) {
      const c = ev.contributor;
      let acc = map.get(c.login);
      if (!acc) {
        acc = {
          login: c.login,
          name: c.name,
          avatarUrl: c.avatarUrl,
          htmlUrl: c.htmlUrl,
          orgRole: c.orgRole,
          rawScore: 0,
          qualityAcc: createQualityAccumulator(),
          eventsCount: 0,
          prsMerged: 0,
          prsOpened: 0,
          reviewsCount: 0,
          commitsCount: 0,
          issuesCount: 0,
          privateContributionsCount: 0,
          repoScores: new Map(),
          repoSnapshots: new Map(),
        };
        map.set(c.login, acc);
      }

      acc.rawScore += ev.finalScore;
      recordQualityEvent(
        acc.qualityAcc,
        ev.type,
        ev.qualityMultiplier,
        ev.antiGamingFactor
      );
      recordQualityEvent(
        orgQualityAcc,
        ev.type,
        ev.qualityMultiplier,
        ev.antiGamingFactor
      );
      acc.eventsCount += 1;
      if (ev.isPrivateRepo) acc.privateContributionsCount += 1;

      const dayKey = ev.occurredAt.toISOString().slice(0, 10);
      const bucket = dayBuckets.get(dayKey) ?? {
        date: dayKey,
        prs: 0,
        reviews: 0,
        commits: 0,
        issues: 0,
      };

      if (ev.type === "PR_MERGED") {
        acc.prsMerged += 1;
        totalPrsMerged += 1;
        bucket.prs += 1;
      } else if (ev.type === "PR_OPENED") {
        acc.prsOpened += 1;
      } else if (ev.type === "CODE_REVIEW") {
        acc.reviewsCount += 1;
        totalReviewsCount += 1;
        bucket.reviews += 1;
      } else if (ev.type === "COMMIT") {
        acc.commitsCount += 1;
        totalCommitsCount += 1;
        bucket.commits += 1;
      } else if (ev.type === "ISSUE_OPENED" || ev.type === "ISSUE_TRIAGED") {
        acc.issuesCount += 1;
        totalIssuesCount += 1;
        bucket.issues += 1;
      }
      dayBuckets.set(dayKey, bucket);

      const repoLabel =
        ev.repository.isPrivate && !options.canViewPrivate
          ? "Private Repository"
          : ev.repository.name;
      acc.repoScores.set(
        repoLabel,
        (acc.repoScores.get(repoLabel) ?? 0) + ev.finalScore
      );

      let snap = acc.repoSnapshots.get(ev.repositoryId);
      if (!snap) {
        snap = {
          repositoryId: ev.repositoryId,
          repositoryName: ev.repository.name,
          isPrivate: ev.repository.isPrivate,
          tier: ev.repository.tier,
          rawScore: 0,
          eventsCount: 0,
          prsMerged: 0,
          substantiveReviews: 0,
        };
        acc.repoSnapshots.set(ev.repositoryId, snap);
      }
      snap.rawScore += ev.finalScore;
      snap.eventsCount += 1;
      if (ev.type === "PR_MERGED") snap.prsMerged += 1;
      if (isSubstantiveReviewEvent(ev, weights)) snap.substantiveReviews += 1;
    }

    let list: LeaderboardEntry[] = Array.from(map.values()).map((acc) => {
      let topRepo: string | null = null;
      let topRepoScore = -1;
      for (const [repoName, score] of acc.repoScores.entries()) {
        if (score > topRepoScore) {
          topRepoScore = score;
          topRepo = repoName;
        }
      }

      const qualityByFactor = finalizeQualityBreakdown(acc.qualityAcc);
      const multiRepo = computeMultiRepoBonus(
        Array.from(acc.repoSnapshots.values()),
        acc.rawScore,
        weights.multiRepo
      );

      return {
        rank: 0,
        login: acc.login,
        name: acc.name,
        avatarUrl: acc.avatarUrl,
        htmlUrl: acc.htmlUrl,
        orgRole: acc.orgRole,
        rawScore: multiRepo.rawScore,
        multiRepoMultiplier: multiRepo.multiplier,
        multiRepoBonusPoints: multiRepo.bonusPoints,
        qualifiedReposCount: multiRepo.qualifiedReposCount,
        effectiveRepoCredits: multiRepo.effectiveRepoCredits,
        totalReposCount: multiRepo.totalReposTouched,
        topRepoShare: multiRepo.topRepoShare,
        multiRepoConcentrationCapped: multiRepo.concentrationCapped,
        multiRepoTierLabel: multiRepo.tierLabel,
        totalScore: multiRepo.finalScore,
        avgQualityMultiplier: qualityByFactor.overall,
        qualityByFactor,
        eventsCount: acc.eventsCount,
        prsMerged: acc.prsMerged,
        prsOpened: acc.prsOpened,
        reviewsCount: acc.reviewsCount,
        commitsCount: acc.commitsCount,
        issuesCount: acc.issuesCount,
        topRepo,
        privateContributionsCount: acc.privateContributionsCount,
      };
    });

    if (search) {
      list = list.filter(
        (item) =>
          item.login.toLowerCase().includes(search) ||
          (item.name?.toLowerCase().includes(search) ?? false)
      );
    }

    // Track filtering/sorting
    if (track === "builders") {
      list.sort(
        (a, b) => b.prsMerged - a.prsMerged || b.totalScore - a.totalScore
      );
    } else if (track === "reviewers") {
      list.sort(
        (a, b) => b.reviewsCount - a.reviewsCount || b.totalScore - a.totalScore
      );
    } else if (track === "maintainers") {
      list.sort(
        (a, b) => b.issuesCount - a.issuesCount || b.totalScore - a.totalScore
      );
    } else if (track === "cross_repo") {
      list.sort(
        (a, b) =>
          b.effectiveRepoCredits - a.effectiveRepoCredits ||
          b.qualifiedReposCount - a.qualifiedReposCount ||
          b.totalScore - a.totalScore
      );
    } else if (track === "quality") {
      if (qualityFactor === "overall") {
        list = list.filter((item) => item.eventsCount >= 3);
        list.sort(
          (a, b) =>
            b.avgQualityMultiplier - a.avgQualityMultiplier ||
            b.totalScore - a.totalScore
        );
      } else {
        const minTwo = list.filter(
          (item) =>
            item.qualityByFactor.counts[qualityFactor] >= 2 &&
            item.qualityByFactor[qualityFactor] !== null
        );
        list =
          minTwo.length > 0
            ? minTwo
            : list.filter((item) => item.qualityByFactor[qualityFactor] !== null);
        list.sort(
          (a, b) =>
            (b.qualityByFactor[qualityFactor] ?? 0) -
              (a.qualityByFactor[qualityFactor] ?? 0) ||
            b.qualityByFactor.counts[qualityFactor] -
              a.qualityByFactor.counts[qualityFactor] ||
            b.totalScore - a.totalScore
        );
      }
    } else {
      list.sort((a, b) => b.totalScore - a.totalScore);
    }

    const ranked = list.map((item, idx) => ({ ...item, rank: idx + 1 }));
    const totalScore = ranked.reduce((sum, r) => sum + r.totalScore, 0);
    const orgAvgQuality = finalizeQualityBreakdown(orgQualityAcc).overall;
    const dailyActivity = Array.from(dayBuckets.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    const activityMix = [
      { name: "PRs Merged", count: totalPrsMerged },
      { name: "Reviews", count: totalReviewsCount },
      { name: "Commits", count: totalCommitsCount },
      { name: "Issues", count: totalIssuesCount },
    ];

    return {
      dbReady: true,
      range,
      track,
      qualityFactor,
      entries: ranked,
      summary: {
        totalContributors: ranked.length,
        totalScore: Number(totalScore.toFixed(1)),
        totalEvents: events.length,
        prsMerged: totalPrsMerged,
        reviewsCount: totalReviewsCount,
        avgQuality: orgAvgQuality,
        lastSyncedAt: lastSync?.finishedAt?.toISOString() ?? null,
      },
      charts: {
        dailyActivity,
        activityMix,
      },
    };
  } catch {
    return {
      dbReady: false,
      range,
      track,
      qualityFactor,
      entries: [],
      summary: {
        totalContributors: 0,
        totalScore: 0,
        totalEvents: 0,
        prsMerged: 0,
        reviewsCount: 0,
        avgQuality: 1.0,
        lastSyncedAt: null,
      },
      charts: {
        dailyActivity: [],
        activityMix: [],
      },
    };
  }
}

export interface ReceiptEventItem {
  id: string;
  type: EventType;
  occurredAt: string;
  title: string;
  url: string | null;
  isPrivateRepo: boolean;
  repositoryName: string;
  repositoryTier: RepoTier;
  meaningfulLines: number;
  basePoints: number;
  qualityMultiplier: number;
  repoTierWeight: number;
  antiGamingFactor: number;
  finalScore: number;
  qualityBreakdown: QualityRuleHit[];
}

export async function getContributorProfile(
  login: string,
  canViewPrivate: boolean
) {
  if (!isDatabaseConfigured()) return null;

  const [contributor, weights] = await Promise.all([
    prisma.contributor.findUnique({
      where: { login },
      include: {
        events: {
          where: {
            repository: { tier: { not: "EXCLUDED" } },
          },
          orderBy: { occurredAt: "desc" },
          include: {
            repository: {
              select: {
                id: true,
                name: true,
                tier: true,
                isPrivate: true,
              },
            },
          },
        },
      },
    }),
    getActiveScoringWeights(),
  ]);

  if (!contributor) return null;

  let rawScore = 0;
  const qualityAcc = createQualityAccumulator();
  let prsMerged = 0;
  let reviews = 0;
  let commits = 0;
  let issues = 0;
  const repoBreakdownMap = new Map<string, number>();
  const repoSnapshots = new Map<string, RepoContributionSnapshot>();
  const activeDays = new Set<string>();
  const receiptEvents: ReceiptEventItem[] = [];

  for (const ev of contributor.events) {
    rawScore += ev.finalScore;
    recordQualityEvent(
      qualityAcc,
      ev.type,
      ev.qualityMultiplier,
      ev.antiGamingFactor
    );
    activeDays.add(ev.occurredAt.toISOString().slice(0, 10));

    if (ev.type === "PR_MERGED") prsMerged += 1;
    else if (ev.type === "CODE_REVIEW") reviews += 1;
    else if (ev.type === "COMMIT") commits += 1;
    else if (ev.type === "ISSUE_OPENED" || ev.type === "ISSUE_TRIAGED")
      issues += 1;

    const masked = maskEventForViewer(
      {
        id: ev.id,
        type: ev.type,
        title: ev.title,
        url: ev.url,
        isPrivateRepo: ev.isPrivateRepo,
        repositoryName: ev.repository.name,
      },
      canViewPrivate
    );

    repoBreakdownMap.set(
      masked.repositoryName,
      (repoBreakdownMap.get(masked.repositoryName) ?? 0) + ev.finalScore
    );

    let snap = repoSnapshots.get(ev.repositoryId);
    if (!snap) {
      snap = {
        repositoryId: ev.repositoryId,
        repositoryName: ev.repository.name,
        isPrivate: ev.repository.isPrivate,
        tier: ev.repository.tier,
        rawScore: 0,
        eventsCount: 0,
        prsMerged: 0,
        substantiveReviews: 0,
      };
      repoSnapshots.set(ev.repositoryId, snap);
    }
    snap.rawScore += ev.finalScore;
    snap.eventsCount += 1;
    if (ev.type === "PR_MERGED") snap.prsMerged += 1;
    if (isSubstantiveReviewEvent(ev, weights)) snap.substantiveReviews += 1;

    if (receiptEvents.length < 150) {
      receiptEvents.push({
        id: ev.id,
        type: ev.type,
        occurredAt: ev.occurredAt.toISOString(),
        title: masked.title,
        url: masked.url,
        isPrivateRepo: ev.isPrivateRepo,
        repositoryName: masked.repositoryName,
        repositoryTier: ev.repository.tier,
        meaningfulLines: ev.meaningfulLines,
        basePoints: ev.basePoints,
        qualityMultiplier: ev.qualityMultiplier,
        repoTierWeight: ev.repoTierWeight,
        antiGamingFactor: ev.antiGamingFactor,
        finalScore: ev.finalScore,
        qualityBreakdown: Array.isArray(ev.qualityBreakdown)
          ? (ev.qualityBreakdown as unknown as QualityRuleHit[])
          : [],
      });
    }
  }

  const qualityByFactor = finalizeQualityBreakdown(qualityAcc);
  const avgQuality = qualityByFactor.overall;

  const rawMultiRepo = computeMultiRepoBonus(
    Array.from(repoSnapshots.values()),
    rawScore,
    weights.multiRepo
  );

  // Mask private repository names distinctly for unauthenticated viewers while preserving multi-repo depth visibility
  let privateRepoIndex = 0;
  const multiRepo: MultiRepoBonusResult = {
    ...rawMultiRepo,
    repos: rawMultiRepo.repos.map((r) => {
      if (r.isPrivate && !canViewPrivate) {
        privateRepoIndex += 1;
        return {
          ...r,
          repositoryName: `Private Repository #${privateRepoIndex}`,
        };
      }
      return r;
    }),
  };

  // Normalized 0-100 radar axes
  const radarData = [
    { metric: "PR Delivery", value: Math.min(100, prsMerged * 14) },
    { metric: "Code Reviews", value: Math.min(100, reviews * 12) },
    { metric: "Commits", value: Math.min(100, commits * 5) },
    { metric: "Issue Triage", value: Math.min(100, issues * 16) },
    {
      metric: "Work Quality",
      value: Math.min(100, Math.round(((avgQuality - 0.5) / 1.0) * 100)),
    },
    {
      metric: "Cross-Repo",
      value: Math.min(
        100,
        Math.round((multiRepo.effectiveRepoCredits / 8) * 100)
      ),
    },
    { metric: "Consistency", value: Math.min(100, activeDays.size * 6) },
  ];

  const repoDistribution = Array.from(repoBreakdownMap.entries())
    .map(([name, score]) => ({ name, score: Number(score.toFixed(1)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  return {
    contributor: {
      login: contributor.login,
      name: contributor.name,
      avatarUrl: contributor.avatarUrl,
      htmlUrl: contributor.htmlUrl,
      orgRole: contributor.orgRole,
    },
    stats: {
      rawScore: multiRepo.rawScore,
      totalScore: multiRepo.finalScore,
      avgQualityMultiplier: avgQuality,
      qualityByFactor,
      eventsCount: contributor.events.length,
      prsMerged,
      reviews,
      commits,
      issues,
      activeDays: activeDays.size,
    },
    multiRepo,
    multiRepoConfig: weights.multiRepo,
    radarData,
    repoDistribution,
    receiptEvents,
  };
}

export async function getOrgPulseData(
  range: TimeRange,
  canViewPrivate: boolean
) {
  if (!isDatabaseConfigured()) {
    return {
      dbReady: false,
      kpis: {
        activeContributors: 0,
        prsMerged: 0,
        reviewsCompleted: 0,
        commitsCount: 0,
        issuesHandled: 0,
        reviewToPrRatio: 0,
        avgQualityMultiplier: 1.0,
        qualityByFactor: finalizeQualityBreakdown(createQualityAccumulator()),
        totalRepos: 0,
        privateReposCount: 0,
        activeReposCount: 0,
      },
      timeline: [],
      typeMix: [],
      tierMix: [],
      qualityTrend: [],
      languages: [],
      recentFeed: [],
    };
  }

  const startDate = getRangeStartDate(range);

  const [events, repos] = await Promise.all([
    prisma.contributionEvent.findMany({
      where: {
        ...(startDate ? { occurredAt: { gte: startDate } } : {}),
        contributor: { isBot: false, isExcluded: false },
      },
      orderBy: { occurredAt: "desc" },
      include: {
        contributor: {
          select: { login: true, avatarUrl: true },
        },
        repository: {
          select: { name: true, isPrivate: true, language: true, tier: true },
        },
      },
    }),
    prisma.repository.findMany({
      select: {
        id: true,
        isPrivate: true,
        isArchived: true,
        language: true,
        lastPushedAt: true,
      },
    }),
  ]);

  const activeContributorsSet = new Set<string>();
  const activeReposSet = new Set<string>();
  let prsMerged = 0;
  let reviewsCompleted = 0;
  let commitsCount = 0;
  let issuesHandled = 0;
  const qualityAcc = createQualityAccumulator();

  const dayBuckets = new Map<
    string,
    { date: string; prs: number; reviews: number; commits: number; issues: number }
  >();
  const dayQualityBuckets = new Map<string, { sum: number; count: number }>();
  const tierStats = new Map<RepoTier, { score: number; events: number }>();
  const typeCounts = new Map<EventType, number>();

  for (const ev of events) {
    activeContributorsSet.add(ev.contributor.login);
    activeReposSet.add(ev.repository.name);
    recordQualityEvent(
      qualityAcc,
      ev.type,
      ev.qualityMultiplier,
      ev.antiGamingFactor
    );

    typeCounts.set(ev.type, (typeCounts.get(ev.type) ?? 0) + 1);

    const dayKey = ev.occurredAt.toISOString().slice(0, 10);
    const bucket = dayBuckets.get(dayKey) ?? {
      date: dayKey,
      prs: 0,
      reviews: 0,
      commits: 0,
      issues: 0,
    };

    const isQualityEligible =
      !(ev.type === "CODE_REVIEW" && ev.antiGamingFactor === 0) &&
      ev.type !== "ISSUE_TRIAGED";
    if (isQualityEligible) {
      const qBucket = dayQualityBuckets.get(dayKey) ?? { sum: 0, count: 0 };
      qBucket.sum += ev.qualityMultiplier;
      qBucket.count += 1;
      dayQualityBuckets.set(dayKey, qBucket);
    }

    const tierStat = tierStats.get(ev.repository.tier) ?? { score: 0, events: 0 };
    tierStat.score += ev.finalScore;
    tierStat.events += 1;
    tierStats.set(ev.repository.tier, tierStat);

    if (ev.type === "PR_MERGED") {
      prsMerged += 1;
      bucket.prs += 1;
    } else if (ev.type === "CODE_REVIEW") {
      reviewsCompleted += 1;
      bucket.reviews += 1;
    } else if (ev.type === "COMMIT") {
      commitsCount += 1;
      bucket.commits += 1;
    } else if (ev.type === "ISSUE_OPENED" || ev.type === "ISSUE_TRIAGED") {
      issuesHandled += 1;
      bucket.issues += 1;
    }
    dayBuckets.set(dayKey, bucket);
  }

  const timeline = Array.from(dayBuckets.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const qualityTrend = Array.from(dayQualityBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, stats]) => ({
      date,
      avgQuality: Number((stats.sum / stats.count).toFixed(2)),
    }));

  const tierLabels: Record<RepoTier, string> = {
    PRODUCTION: "Production",
    COMMUNITY: "Community",
    ACADEMIC: "Academic",
    EXCLUDED: "Excluded",
  };
  const tierOrder: RepoTier[] = ["PRODUCTION", "COMMUNITY", "ACADEMIC"];
  const tierMix = tierOrder.map((tier) => ({
    tier: tierLabels[tier],
    score: Number((tierStats.get(tier)?.score ?? 0).toFixed(1)),
    events: tierStats.get(tier)?.events ?? 0,
  }));

  const reviewToPrRatio =
    prsMerged > 0 ? Number((reviewsCompleted / prsMerged).toFixed(1)) : 0;

  const langCounts = new Map<string, number>();
  let privateReposCount = 0;
  for (const repo of repos) {
    if (repo.isPrivate) privateReposCount += 1;
    if (repo.language) {
      langCounts.set(repo.language, (langCounts.get(repo.language) ?? 0) + 1);
    }
  }

  const languages = Array.from(langCounts.entries())
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const typeMix = [
    { name: "PRs Merged", count: typeCounts.get("PR_MERGED") ?? 0 },
    { name: "Code Reviews", count: typeCounts.get("CODE_REVIEW") ?? 0 },
    { name: "Commits", count: typeCounts.get("COMMIT") ?? 0 },
    {
      name: "Issues",
      count:
        (typeCounts.get("ISSUE_OPENED") ?? 0) +
        (typeCounts.get("ISSUE_TRIAGED") ?? 0),
    },
  ];

  const recentFeed = events.slice(0, 20).map((ev) => {
    const masked = maskEventForViewer(
      {
        id: ev.id,
        type: ev.type,
        title: ev.title,
        url: ev.url,
        isPrivateRepo: ev.isPrivateRepo,
        repositoryName: ev.repository.name,
      },
      canViewPrivate
    );

    return {
      id: ev.id,
      type: ev.type,
      occurredAt: ev.occurredAt.toISOString(),
      title: masked.title,
      url: masked.url,
      isPrivateRepo: ev.isPrivateRepo,
      repositoryName: masked.repositoryName,
      contributorLogin: ev.contributor.login,
      contributorAvatar: ev.contributor.avatarUrl,
      finalScore: ev.finalScore,
      qualityMultiplier: ev.qualityMultiplier,
    };
  });

  const orgQualityByFactor = finalizeQualityBreakdown(qualityAcc);

  return {
    dbReady: true,
    kpis: {
      activeContributors: activeContributorsSet.size,
      prsMerged,
      reviewsCompleted,
      commitsCount,
      issuesHandled,
      reviewToPrRatio,
      avgQualityMultiplier: orgQualityByFactor.overall,
      qualityByFactor: orgQualityByFactor,
      totalRepos: repos.length,
      privateReposCount,
      activeReposCount: activeReposSet.size,
    },
    timeline,
    typeMix,
    tierMix,
    qualityTrend,
    languages,
    recentFeed,
  };
}

export type RepoHealth = "Active" | "Needs Review" | "Stale" | "Archived";

function computeRepoHealth(repo: {
  isArchived: boolean;
  openPrsCount: number;
  lastPushedAt: Date | null;
}): RepoHealth {
  if (repo.isArchived) return "Archived";
  if (repo.openPrsCount >= 3) return "Needs Review";
  if (!repo.lastPushedAt) return "Stale";
  const daysSincePush =
    (Date.now() - repo.lastPushedAt.getTime()) / (1000 * 60 * 60 * 24);
  if (daysSincePush > 90) return "Stale";
  return "Active";
}

export async function getRepositoriesData(canViewPrivate: boolean) {
  if (!isDatabaseConfigured()) {
    return { dbReady: false, repositories: [], hiddenPrivateCount: 0 };
  }

  const allRepos = await prisma.repository.findMany({
    orderBy: [{ lastPushedAt: "desc" }, { name: "asc" }],
    include: {
      events: {
        select: {
          type: true,
          finalScore: true,
          qualityMultiplier: true,
          antiGamingFactor: true,
          contributorId: true,
        },
      },
    },
  });

  const hiddenPrivateCount = canViewPrivate
    ? 0
    : allRepos.filter((r) => r.isPrivate).length;

  const visibleRepos = canViewPrivate
    ? allRepos
    : allRepos.filter((r) => !r.isPrivate);

  const repositories = visibleRepos.map((repo) => {
    const totalScore = repo.events.reduce((s, e) => s + e.finalScore, 0);
    const qualityAcc = createQualityAccumulator();
    for (const e of repo.events) {
      recordQualityEvent(
        qualityAcc,
        e.type,
        e.qualityMultiplier,
        e.antiGamingFactor
      );
    }
    const avgQuality = finalizeQualityBreakdown(qualityAcc).overall;
    const contributors = new Set(repo.events.map((e) => e.contributorId)).size;

    return {
      id: repo.id,
      name: repo.name,
      fullName: repo.fullName,
      description: repo.description,
      htmlUrl: repo.htmlUrl,
      language: repo.language,
      isPrivate: repo.isPrivate,
      isArchived: repo.isArchived,
      tier: repo.tier,
      tierWeight: repo.tierWeight,
      starsCount: repo.starsCount,
      forksCount: repo.forksCount,
      openIssuesCount: repo.openIssuesCount,
      openPrsCount: repo.openPrsCount,
      lastPushedAt: repo.lastPushedAt?.toISOString() ?? null,
      health: computeRepoHealth(repo),
      totalScore: Number(totalScore.toFixed(1)),
      avgQualityMultiplier: Number(avgQuality.toFixed(2)),
      eventsCount: repo.events.length,
      contributorsCount: contributors,
    };
  });

  return {
    dbReady: true,
    repositories,
    hiddenPrivateCount,
  };
}

export async function getRepositoryDetail(
  name: string,
  canViewPrivate: boolean
) {
  if (!isDatabaseConfigured()) return { status: "not_configured" as const };

  const repo = await prisma.repository.findUnique({
    where: { name },
    include: {
      events: {
        orderBy: { occurredAt: "desc" },
        include: {
          contributor: {
            select: { login: true, name: true, avatarUrl: true, isBot: true },
          },
        },
      },
    },
  });

  if (!repo) return { status: "not_found" as const };
  if (repo.isPrivate && !canViewPrivate) {
    return { status: "forbidden" as const };
  }

  const contributorScores = new Map<
    string,
    {
      login: string;
      avatarUrl: string | null;
      score: number;
      events: number;
      prs: number;
      reviews: number;
      commits: number;
    }
  >();

  const timelineMap = new Map<string, { date: string; score: number; count: number }>();
  let totalScore = 0;

  for (const ev of repo.events) {
    if (ev.contributor.isBot) continue;
    totalScore += ev.finalScore;

    const c = contributorScores.get(ev.contributor.login) ?? {
      login: ev.contributor.login,
      avatarUrl: ev.contributor.avatarUrl,
      score: 0,
      events: 0,
      prs: 0,
      reviews: 0,
      commits: 0,
    };
    c.score += ev.finalScore;
    c.events += 1;
    if (ev.type === "PR_MERGED") c.prs += 1;
    else if (ev.type === "CODE_REVIEW") c.reviews += 1;
    else if (ev.type === "COMMIT") c.commits += 1;
    contributorScores.set(ev.contributor.login, c);

    const day = ev.occurredAt.toISOString().slice(0, 10);
    const bucket = timelineMap.get(day) ?? { date: day, score: 0, count: 0 };
    bucket.score += ev.finalScore;
    bucket.count += 1;
    timelineMap.set(day, bucket);
  }

  const leaderboard = Array.from(contributorScores.values())
    .map((item) => ({ ...item, score: Number(item.score.toFixed(1)) }))
    .sort((a, b) => b.score - a.score);

  const topContributorShare =
    totalScore > 0 && leaderboard[0]
      ? Math.round((leaderboard[0].score / totalScore) * 100)
      : 0;

  const busFactorRisk =
    leaderboard.length <= 1 || topContributorShare >= 75
      ? "High"
      : topContributorShare >= 50
        ? "Moderate"
        : "Healthy";

  return {
    status: "ok" as const,
    repository: {
      name: repo.name,
      fullName: repo.fullName,
      description: repo.description,
      htmlUrl: repo.htmlUrl,
      language: repo.language,
      isPrivate: repo.isPrivate,
      isArchived: repo.isArchived,
      tier: repo.tier,
      tierWeight: repo.tierWeight,
      starsCount: repo.starsCount,
      forksCount: repo.forksCount,
      openIssuesCount: repo.openIssuesCount,
      openPrsCount: repo.openPrsCount,
      health: computeRepoHealth(repo),
      lastPushedAt: repo.lastPushedAt?.toISOString() ?? null,
      totalScore: Number(totalScore.toFixed(1)),
      eventsCount: repo.events.length,
    },
    busFactor: {
      topContributor: leaderboard[0]?.login ?? null,
      topContributorShare,
      activeContributors: leaderboard.length,
      risk: busFactorRisk,
    },
    leaderboard,
    timeline: Array.from(timelineMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    recentEvents: repo.events.slice(0, 30).map((ev) => ({
      id: ev.id,
      type: ev.type,
      title: ev.title,
      url: ev.url,
      occurredAt: ev.occurredAt.toISOString(),
      contributorLogin: ev.contributor.login,
      contributorAvatar: ev.contributor.avatarUrl,
      finalScore: ev.finalScore,
      qualityMultiplier: ev.qualityMultiplier,
    })),
  };
}
