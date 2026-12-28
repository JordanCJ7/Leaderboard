import type { Octokit } from "@octokit/rest";
import type { EventType } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  inferDefaultRepoTier,
  type ScoringWeights,
} from "@/lib/scoring/config";
import {
  calculateMeaningfulLines,
  extractLabelNames,
  hasLinkedIssueReference,
  hasMultiLineCommitBody,
  hasNoIssueLabel,
  isBotLogin,
  isConventionalCommitMessage,
  isStructuredMarkdown,
} from "@/lib/scoring/filter";
import { scoreContributionEvent } from "@/lib/scoring/engine";
import { getActiveScoringWeights } from "@/lib/scoring/recalculate";
import { getGitHubClient, getGitHubOrgName } from "./client";

interface UpsertContributorInput {
  githubId: number;
  login: string;
  name?: string | null;
  avatarUrl?: string | null;
  htmlUrl?: string | null;
}

async function upsertContributor(input: UpsertContributorInput) {
  return prisma.contributor.upsert({
    where: { githubId: input.githubId },
    create: {
      githubId: input.githubId,
      login: input.login,
      name: input.name ?? null,
      avatarUrl: input.avatarUrl ?? null,
      htmlUrl: input.htmlUrl ?? `https://github.com/${input.login}`,
      isBot: isBotLogin(input.login),
    },
    update: {
      login: input.login,
      ...(input.name ? { name: input.name } : {}),
      ...(input.avatarUrl ? { avatarUrl: input.avatarUrl } : {}),
      ...(input.htmlUrl ? { htmlUrl: input.htmlUrl } : {}),
      isBot: isBotLogin(input.login),
    },
  });
}

async function countPriorSameDayEvents(
  contributorId: string,
  type: EventType,
  occurredAt: Date,
  excludeExternalId?: string
): Promise<number> {
  const dayStart = new Date(occurredAt);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

  return prisma.contributionEvent.count({
    where: {
      contributorId,
      type,
      occurredAt: {
        gte: dayStart,
        lt: dayEnd,
      },
      ...(excludeExternalId ? { externalId: { not: excludeExternalId } } : {}),
    },
  });
}

async function countPriorSameDayLowValueCommits(
  contributorId: string,
  occurredAt: Date,
  lowValueMaxLines: number,
  excludeExternalId?: string
): Promise<number> {
  const dayStart = new Date(occurredAt);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

  return prisma.contributionEvent.count({
    where: {
      contributorId,
      type: "COMMIT",
      meaningfulLines: {
        lt: lowValueMaxLines,
      },
      occurredAt: {
        gte: dayStart,
        lt: dayEnd,
      },
      ...(excludeExternalId ? { externalId: { not: excludeExternalId } } : {}),
    },
  });
}

async function getPriorPrReviewState(
  contributorId: string,
  repositoryId: string,
  ghRepoId: number,
  prNumber: number,
  excludeExternalId?: string
): Promise<{ maxQuality: number | null; count: number }> {
  const prefix = `review:${ghRepoId}:${prNumber}:`;
  const priorReviews = await prisma.contributionEvent.findMany({
    where: {
      contributorId,
      repositoryId,
      type: "CODE_REVIEW",
      antiGamingFactor: { gt: 0 },
      externalId: {
        startsWith: prefix,
        ...(excludeExternalId ? { not: excludeExternalId } : {}),
      },
    },
    select: {
      qualityMultiplier: true,
    },
  });

  if (priorReviews.length === 0) {
    return { maxQuality: null, count: 0 };
  }

  let maxQuality = 0;
  for (const r of priorReviews) {
    if (r.qualityMultiplier > maxQuality) {
      maxQuality = r.qualityMultiplier;
    }
  }

  return { maxQuality, count: priorReviews.length };
}

async function hasGitHubDevelopmentLinkedIssue(
  octokit: Octokit,
  owner: string,
  repo: string,
  prNumber: number
): Promise<boolean> {
  try {
    const data = await octokit.graphql<{
      repository?: {
        pullRequest?: {
          closingIssuesReferences?: {
            totalCount?: number;
          };
        };
      };
    }>(
      `query ($owner: String!, $repo: String!, $prNumber: Int!) {
        repository(owner: $owner, name: $repo) {
          pullRequest(number: $prNumber) {
            closingIssuesReferences(first: 1) {
              totalCount
            }
          }
        }
      }`,
      { owner, repo, prNumber }
    );
    const totalCount =
      data?.repository?.pullRequest?.closingIssuesReferences?.totalCount ?? 0;
    if (totalCount > 0) return true;
  } catch {
    // Fallback to REST timeline API when GraphQL is unavailable
    try {
      const { data: timeline } =
        await octokit.rest.issues.listEventsForTimeline({
          owner,
          repo,
          issue_number: prNumber,
          per_page: 50,
        });
      if (timeline.some((ev) => ev.event === "connected")) {
        return true;
      }
    } catch {
      // Ignore permission or network failures
    }
  }
  return false;
}

async function getPrCiPassedStatus(
  octokit: Octokit,
  owner: string,
  repo: string,
  headSha: string
): Promise<boolean | null> {
  try {
    const { data: checkRuns } = await octokit.rest.checks.listForRef({
      owner,
      repo,
      ref: headSha,
      per_page: 30,
    });

    if (checkRuns.total_count > 0) {
      const completed = checkRuns.check_runs.filter(
        (run) => run.status === "completed"
      );
      if (completed.length > 0) {
        const anyFailed = completed.some(
          (run) =>
            run.conclusion === "failure" ||
            run.conclusion === "timed_out" ||
            run.conclusion === "action_required"
        );
        if (anyFailed) return false;
        const anySuccess = completed.some(
          (run) => run.conclusion === "success"
        );
        if (anySuccess) return true;
      }
    }

    const { data: combined } = await octokit.rest.repos.getCombinedStatusForRef({
      owner,
      repo,
      ref: headSha,
    });
    if (combined.total_count > 0) {
      if (combined.state === "success") return true;
      if (combined.state === "failure" || combined.state === "error") return false;
    }
  } catch {
    // Missing checks:read permission or deleted branch ref
  }
  return null;
}

export interface SyncResult {
  reposProcessed: number;
  eventsProcessed: number;
  org: string;
}

function formatSyncError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes("Can't reach database server") || raw.includes("P1001")) {
    return "Database connection dropped mid-sync. Click Sync again to resume.";
  }
  if (raw.includes("connection pool") || raw.includes("P2024")) {
    return "Database connection pool timed out. Click Sync again to resume.";
  }
  if (raw.includes("rate limit") || raw.includes("403")) {
    return "GitHub API rate limit reached. Wait a few minutes and click Sync again to resume.";
  }
  // Take only the last non-empty line (Prisma puts the actual reason at the end after the code frame)
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("→") && !/^\d+\s/.test(l) && !l.includes("__TURBOPACK__"));
  const lastLine = lines[lines.length - 1] ?? "Sync interrupted by an unexpected error.";
  return lastLine.slice(0, 180);
}

export async function syncOrganization(options?: {
  lookbackDays?: number | null;
  sinceDate?: Date | null;
  untilDate?: Date | null;
  repoNames?: string[];
  source?: string;
}): Promise<SyncResult> {
  const lookbackDays =
    options?.lookbackDays === null ? null : (options?.lookbackDays ?? 90);
  const source = options?.source ?? "manual";
  const org = getGitHubOrgName();
  const octokit = getGitHubClient();
  const weights = await getActiveScoringWeights();

  const targetRepoNames = Array.from(
    new Set(
      (options?.repoNames ?? [])
        .map((r) => r.trim())
        .filter(Boolean)
    )
  );
  const isTargetedSync = targetRepoNames.length > 0;

  // Mark any stale RUNNING logs older than 15 minutes as INTERRUPTED
  const staleCutoff = new Date(Date.now() - 15 * 60 * 1000);
  await prisma.syncLog
    .updateMany({
      where: { status: "RUNNING", startedAt: { lt: staleCutoff } },
      data: {
        status: "INTERRUPTED",
        message: "Previous sync stopped before finishing (server restart or timeout).",
        finishedAt: new Date(),
      },
    })
    .catch(() => {});

  const sinceDate = options?.sinceDate
    ? new Date(options.sinceDate)
    : lookbackDays === null
      ? new Date("2010-01-01T00:00:00.000Z")
      : (() => {
          const d = new Date();
          d.setUTCDate(d.getUTCDate() - lookbackDays);
          return d;
        })();

  const untilDate = options?.untilDate ? new Date(options.untilDate) : null;

  const periodLabel = options?.sinceDate
    ? `${sinceDate.toISOString().slice(0, 10)} → ${(untilDate ?? new Date()).toISOString().slice(0, 10)}`
    : lookbackDays === null
      ? "all-time"
      : `${lookbackDays}d`;

  const scopeLabel = isTargetedSync
    ? targetRepoNames.length === 1
      ? targetRepoNames[0]
      : `${targetRepoNames.length} selected repos`
    : org;

  const log = await prisma.syncLog.create({
    data: {
      source,
      status: "RUNNING",
      message: `Syncing ${scopeLabel} (${periodLabel})...`,
    },
  });

  let reposProcessed = 0;
  let eventsProcessed = 0;

  // Cache contributors in memory during sync to avoid thousands of redundant DB upserts
  const contributorCache = new Map<number, { id: string }>();
  async function getOrUpsertContributor(input: UpsertContributorInput) {
    const cached = contributorCache.get(input.githubId);
    if (cached) return cached;
    const record = await upsertContributor(input);
    contributorCache.set(input.githubId, { id: record.id });
    return { id: record.id };
  }

  try {
    // 1. Sync org member roles if accessible (skip on single/targeted repo sync to save API calls)
    if (!isTargetedSync) {
      try {
        const owners = await octokit.paginate(octokit.rest.orgs.listMembers, {
          org,
          role: "admin",
          per_page: 100,
        });
        for (const owner of owners) {
          await prisma.contributor.upsert({
            where: { githubId: owner.id },
            create: {
              githubId: owner.id,
              login: owner.login,
              avatarUrl: owner.avatar_url,
              htmlUrl: owner.html_url,
              isBot: isBotLogin(owner.login),
              orgRole: "owner",
            },
            update: {
              login: owner.login,
              avatarUrl: owner.avatar_url,
              orgRole: "owner",
            },
          });
        }
      } catch {
        // Non-fatal if token lacks org member admin scope
      }
    }

    // 2. Fetch target repos (single/selected repos directly, or all org repos)
    const repos = isTargetedSync
      ? (
          await Promise.all(
            targetRepoNames.map(async (repoName) => {
              const { data } = await octokit.rest.repos.get({
                owner: org,
                repo: repoName,
              });
              return data;
            })
          )
        )
      : await octokit.paginate(octokit.rest.repos.listForOrg, {
          org,
          type: "all",
          sort: "pushed",
          direction: "desc",
          per_page: 100,
        });

    for (const ghRepo of repos) {
      const inferred = inferDefaultRepoTier(
        ghRepo.name,
        Boolean(ghRepo.archived),
        weights
      );

      const existingRepo = await prisma.repository.findUnique({
        where: { githubId: ghRepo.id },
      });

      const effectiveTier = existingRepo?.tier ?? inferred.tier;
      const effectiveTierWeight =
        weights.repoTiers[effectiveTier] ?? inferred.weight;

      const repoRecord = await prisma.repository.upsert({
        where: { githubId: ghRepo.id },
        create: {
          githubId: ghRepo.id,
          name: ghRepo.name,
          fullName: ghRepo.full_name,
          description: ghRepo.description ?? null,
          htmlUrl: ghRepo.html_url,
          language: ghRepo.language ?? null,
          isPrivate: Boolean(ghRepo.private),
          isArchived: Boolean(ghRepo.archived),
          defaultBranch: ghRepo.default_branch ?? "main",
          starsCount: ghRepo.stargazers_count ?? 0,
          forksCount: ghRepo.forks_count ?? 0,
          openIssuesCount: ghRepo.open_issues_count ?? 0,
          tier: effectiveTier,
          tierWeight: effectiveTierWeight,
          lastPushedAt: ghRepo.pushed_at ? new Date(ghRepo.pushed_at) : null,
          lastSyncedAt: new Date(),
        },
        update: {
          name: ghRepo.name,
          fullName: ghRepo.full_name,
          description: ghRepo.description ?? null,
          htmlUrl: ghRepo.html_url,
          language: ghRepo.language ?? null,
          isPrivate: Boolean(ghRepo.private),
          isArchived: Boolean(ghRepo.archived),
          defaultBranch: ghRepo.default_branch ?? "main",
          starsCount: ghRepo.stargazers_count ?? 0,
          forksCount: ghRepo.forks_count ?? 0,
          openIssuesCount: ghRepo.open_issues_count ?? 0,
          tierWeight: effectiveTierWeight,
          lastPushedAt: ghRepo.pushed_at ? new Date(ghRepo.pushed_at) : null,
          lastSyncedAt: new Date(),
        },
      });

      reposProcessed += 1;

      // Skip deep event sync for archived or empty repos
      if (ghRepo.archived || ghRepo.size === 0) continue;
      if (
        !isTargetedSync &&
        ghRepo.pushed_at &&
        new Date(ghRepo.pushed_at) < sinceDate &&
        existingRepo?.lastSyncedAt
      ) {
        continue;
      }

      const prMergedCommitShas = new Set<string>();

      // Preload already-synced externalIds for this repo in 1 query (instead of 1 query per PR/commit)
      const existingRepoEvents = await prisma.contributionEvent.findMany({
        where: { repositoryId: repoRecord.id },
        select: { externalId: true },
      });
      const existingIds = new Set(existingRepoEvents.map((e) => e.externalId));

      // 3. Sync Pull Requests (closed/merged + open)
      const pulls = await octokit.paginate(
        octokit.rest.pulls.list,
        {
          owner: org,
          repo: ghRepo.name,
          state: "all",
          sort: "updated",
          direction: "desc",
          per_page: 50,
        },
        (response, done) => {
          const oldest = response.data[response.data.length - 1];
          if (oldest && new Date(oldest.updated_at) < sinceDate) {
            done();
          }
          return response.data;
        }
      );

      let openPrsCount = 0;
      for (const pr of pulls) {
        if (pr.state === "open") openPrsCount += 1;
        if (new Date(pr.updated_at) < sinceDate) continue;
        if (!pr.user || isBotLogin(pr.user.login)) continue;

        const contributor = await getOrUpsertContributor({
          githubId: pr.user.id,
          login: pr.user.login,
          avatarUrl: pr.user.avatar_url,
          htmlUrl: pr.user.html_url,
        });

        if (pr.merge_commit_sha) {
          prMergedCommitShas.add(pr.merge_commit_sha);
        }

        const isMerged = Boolean(pr.merged_at);
        const eventType: EventType = isMerged ? "PR_MERGED" : "PR_OPENED";
        const occurredAt = new Date(pr.merged_at ?? pr.created_at);
        if (untilDate && occurredAt > untilDate) continue;
        const externalId = `pr:${ghRepo.id}:${pr.number}:${eventType}`;
        const openedExternalId = `pr:${ghRepo.id}:${pr.number}:PR_OPENED`;

        // If the PR is now merged, remove any prior PR_OPENED event so it is never double-counted
        if (isMerged && existingIds.has(openedExternalId)) {
          await prisma.contributionEvent.deleteMany({
            where: { externalId: openedExternalId },
          });
          existingIds.delete(openedExternalId);
        }

        const prLabels = extractLabelNames(pr.labels);
        const noIssueLabel = hasNoIssueLabel(prLabels);
        const prBody = pr.body ?? "";
        const textLinkedIssue = hasLinkedIssueReference(
          `${pr.title} ${prBody}`
        );

        // If merged PR already exists, refresh lightweight metadata (labels, body, linked issue)
        // without re-fetching expensive file diffs, and still continue to sync any new reviews.
        if (isMerged && existingIds.has(externalId)) {
          const existingPr = await prisma.contributionEvent.findUnique({
            where: { externalId },
          });
          if (existingPr) {
            const linkedIssue =
              existingPr.hasLinkedIssue ||
              textLinkedIssue ||
              (!noIssueLabel
                ? await hasGitHubDevelopmentLinkedIssue(
                    octokit,
                    org,
                    ghRepo.name,
                    pr.number
                  )
                : false);

            const priorCount = await countPriorSameDayEvents(
              contributor.id,
              eventType,
              existingPr.occurredAt,
              externalId
            );

            const refreshed = scoreContributionEvent(
              {
                type: eventType,
                repoTierWeight: effectiveTierWeight,
                meaningfulLines: existingPr.meaningfulLines,
                changedFiles: existingPr.changedFiles,
                hasLinkedIssue: linkedIssue,
                hasNoIssueLabel: noIssueLabel,
                ciPassed: existingPr.ciPassed,
                hasTests: existingPr.hasTests,
                prBodyLength: prBody.trim().length,
                sameDayPriorCount: priorCount,
              },
              weights
            );

            await prisma.contributionEvent.update({
              where: { id: existingPr.id },
              data: {
                title: `PR #${pr.number}: ${pr.title}`,
                hasLinkedIssue: linkedIssue,
                metadata: {
                  ...((existingPr.metadata ?? {}) as Record<string, unknown>),
                  prNumber: pr.number,
                  prBodyLength: prBody.trim().length,
                  labels: prLabels,
                  hasNoIssueLabel: noIssueLabel,
                },
                ...refreshed,
                qualityBreakdown: JSON.parse(
                  JSON.stringify(refreshed.qualityBreakdown)
                ),
              },
            });
            eventsProcessed += 1;
          }
        } else {
          // Fetch PR files for meaningful diff metrics (capped at 100 files)
          let filesSummary = {
            meaningfulLines: 0,
            hasTests: false,
            totalAdditions: 0,
            totalDeletions: 0,
            meaningfulFilesCount: 0,
          };
          let filesCount = 0;

          try {
            const { data: prFiles } = await octokit.rest.pulls.listFiles({
              owner: org,
              repo: ghRepo.name,
              pull_number: pr.number,
              per_page: 100,
            });
            filesCount = prFiles.length;
            filesSummary = calculateMeaningfulLines(
              prFiles.map((f) => ({
                filename: f.filename,
                additions: f.additions,
                deletions: f.deletions,
              }))
            );
          } catch {
            // Ignore file fetch failures on huge/locked PRs
          }

          const linkedIssue =
            textLinkedIssue ||
            (!noIssueLabel
              ? await hasGitHubDevelopmentLinkedIssue(
                  octokit,
                  org,
                  ghRepo.name,
                  pr.number
                )
              : false);

          const ciPassed = isMerged
            ? await getPrCiPassedStatus(octokit, org, ghRepo.name, pr.head.sha)
            : null;

          const priorCount = await countPriorSameDayEvents(
            contributor.id,
            eventType,
            occurredAt,
            externalId
          );

          const scored = scoreContributionEvent(
            {
              type: eventType,
              repoTierWeight: effectiveTierWeight,
              meaningfulLines: filesSummary.meaningfulLines,
              changedFiles: filesCount,
              hasLinkedIssue: linkedIssue,
              hasNoIssueLabel: noIssueLabel,
              ciPassed,
              hasTests: filesSummary.hasTests,
              prBodyLength: prBody.trim().length,
              sameDayPriorCount: priorCount,
            },
            weights
          );

          await prisma.contributionEvent.upsert({
            where: { externalId },
            create: {
              externalId,
              type: eventType,
              contributorId: contributor.id,
              repositoryId: repoRecord.id,
              occurredAt,
              title: `PR #${pr.number}: ${pr.title}`,
              url: pr.html_url,
              isPrivateRepo: repoRecord.isPrivate,
              additions: filesSummary.totalAdditions,
              deletions: filesSummary.totalDeletions,
              meaningfulLines: filesSummary.meaningfulLines,
              changedFiles: filesCount,
              hasLinkedIssue: linkedIssue,
              ciPassed,
              hasTests: filesSummary.hasTests,
              metadata: {
                prNumber: pr.number,
                prBodyLength: prBody.trim().length,
                labels: prLabels,
                hasNoIssueLabel: noIssueLabel,
              },
              ...scored,
              qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
            },
            update: {
              occurredAt,
              title: `PR #${pr.number}: ${pr.title}`,
              url: pr.html_url,
              isPrivateRepo: repoRecord.isPrivate,
              additions: filesSummary.totalAdditions,
              deletions: filesSummary.totalDeletions,
              meaningfulLines: filesSummary.meaningfulLines,
              changedFiles: filesCount,
              hasLinkedIssue: linkedIssue,
              ciPassed,
              hasTests: filesSummary.hasTests,
              metadata: {
                prNumber: pr.number,
                prBodyLength: prBody.trim().length,
                labels: prLabels,
                hasNoIssueLabel: noIssueLabel,
              },
              ...scored,
              qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
            },
          });
          eventsProcessed += 1;
        }

        // 4. Sync PR Reviews & inline review comments (chronological order, accurate per-review attribution)
        try {
          const [{ data: reviews }, { data: inlineComments }] =
            await Promise.all([
              octokit.rest.pulls.listReviews({
                owner: org,
                repo: ghRepo.name,
                pull_number: pr.number,
                per_page: 50,
              }),
              octokit.rest.pulls.listReviewComments({
                owner: org,
                repo: ghRepo.name,
                pull_number: pr.number,
                per_page: 100,
              }),
            ]);

          const commentCountByReviewId = new Map<number, number>();
          const unlinkedCommentCountByReviewer = new Map<string, number>();
          for (const comment of inlineComments) {
            if (typeof comment.pull_request_review_id === "number") {
              commentCountByReviewId.set(
                comment.pull_request_review_id,
                (commentCountByReviewId.get(comment.pull_request_review_id) ?? 0) + 1
              );
            } else if (comment.user?.login) {
              unlinkedCommentCountByReviewer.set(
                comment.user.login,
                (unlinkedCommentCountByReviewer.get(comment.user.login) ?? 0) + 1
              );
            }
          }

          const sortedReviews = [...reviews]
            .filter((r) => r.user && !isBotLogin(r.user.login) && r.submitted_at)
            .sort(
              (a, b) =>
                new Date(a.submitted_at ?? 0).getTime() -
                new Date(b.submitted_at ?? 0).getTime()
            );

          const reviewerPrState = new Map<
            string,
            { maxQuality: number; count: number }
          >();

          for (const review of sortedReviews) {
            if (!review.user || !review.submitted_at) continue;

            const reviewDate = new Date(review.submitted_at);
            const isSelfReview = review.user.id === pr.user.id;
            const reviewer = await upsertContributor({
              githubId: review.user.id,
              login: review.user.login,
              avatarUrl: review.user.avatar_url,
              htmlUrl: review.user.html_url,
            });

            const reviewExternalId = `review:${ghRepo.id}:${pr.number}:${review.id}`;
            if (!reviewerPrState.has(reviewer.id)) {
              const dbPrior = await getPriorPrReviewState(
                reviewer.id,
                repoRecord.id,
                ghRepo.id,
                pr.number,
                reviewExternalId
              );
              reviewerPrState.set(reviewer.id, {
                maxQuality: dbPrior.maxQuality ?? 0,
                count: dbPrior.count,
              });
            }

            const inlineCount =
              commentCountByReviewId.get(review.id) ??
              (unlinkedCommentCountByReviewer.get(review.user.login) ?? 0);
            const reviewBody = review.body ?? "";
            const reviewBodyLen = reviewBody.trim().length;
            const hasStructuredFeedback = isStructuredMarkdown(reviewBody);
            const ledToChanges = review.state === "CHANGES_REQUESTED";

            const priorState = reviewerPrState.get(reviewer.id)!;
            const priorReviewCount = await countPriorSameDayEvents(
              reviewer.id,
              "CODE_REVIEW",
              reviewDate,
              reviewExternalId
            );

            const reviewScored = scoreContributionEvent(
              {
                type: "CODE_REVIEW",
                repoTierWeight: effectiveTierWeight,
                reviewCommentsCount: inlineCount,
                reviewState: review.state,
                reviewBodyLength: reviewBodyLen,
                reviewHasStructuredFeedback: hasStructuredFeedback,
                ledToChanges,
                isSelfReview,
                priorPrReviewQuality:
                  !isSelfReview && priorState.maxQuality > 0
                    ? priorState.maxQuality
                    : null,
                priorPrReviewCount: !isSelfReview ? priorState.count : 0,
                sameDayPriorCount: priorReviewCount,
              },
              weights
            );

            if (!isSelfReview) {
              reviewerPrState.set(reviewer.id, {
                maxQuality: Math.max(
                  priorState.maxQuality,
                  reviewScored.qualityMultiplier
                ),
                count: priorState.count + 1,
              });
            }

            if (reviewDate < sinceDate) continue;
            if (untilDate && reviewDate > untilDate) continue;

            await prisma.contributionEvent.upsert({
              where: { externalId: reviewExternalId },
              create: {
                externalId: reviewExternalId,
                type: "CODE_REVIEW",
                contributorId: reviewer.id,
                repositoryId: repoRecord.id,
                occurredAt: reviewDate,
                title: `Reviewed PR #${pr.number}: ${pr.title}`,
                url: review.html_url ?? pr.html_url,
                isPrivateRepo: repoRecord.isPrivate,
                reviewCommentsCount: inlineCount,
                reviewState: review.state,
                reviewBodyLength: reviewBodyLen,
                ledToChanges,
                metadata: {
                  isSelfReview,
                  prNumber: pr.number,
                  reviewHasStructuredFeedback: hasStructuredFeedback,
                },
                ...reviewScored,
                qualityBreakdown: JSON.parse(
                  JSON.stringify(reviewScored.qualityBreakdown)
                ),
              },
              update: {
                occurredAt: reviewDate,
                title: `Reviewed PR #${pr.number}: ${pr.title}`,
                isPrivateRepo: repoRecord.isPrivate,
                reviewCommentsCount: inlineCount,
                reviewState: review.state,
                reviewBodyLength: reviewBodyLen,
                ledToChanges,
                metadata: {
                  isSelfReview,
                  prNumber: pr.number,
                  reviewHasStructuredFeedback: hasStructuredFeedback,
                },
                ...reviewScored,
                qualityBreakdown: JSON.parse(
                  JSON.stringify(reviewScored.qualityBreakdown)
                ),
              },
            });
            eventsProcessed += 1;
          }
        } catch {
          // Non-fatal review fetch error
        }
      }

      await prisma.repository.update({
        where: { id: repoRecord.id },
        data: { openPrsCount },
      });

      // 5. Sync default-branch commits (excluding merge commits & PR merge commits)
      try {
        const commits = await octokit.paginate(
          octokit.rest.repos.listCommits,
          {
            owner: org,
            repo: ghRepo.name,
            sha: repoRecord.defaultBranch,
            since: sinceDate.toISOString(),
            ...(untilDate ? { until: untilDate.toISOString() } : {}),
            per_page: 50,
          },
          (response, done) => {
            if (response.data.length < 50) done();
            return response.data;
          }
        );

        const maxCommitsPerRepo = isTargetedSync ? 400 : 120;
        for (const item of commits.slice(0, maxCommitsPerRepo)) {
          if (item.parents && item.parents.length > 1) continue; // skip merge commits
          if (prMergedCommitShas.has(item.sha)) continue;
          if (!item.author || isBotLogin(item.author.login)) continue;

          const author = await upsertContributor({
            githubId: item.author.id,
            login: item.author.login,
            name: item.commit.author?.name ?? null,
            avatarUrl: item.author.avatar_url,
            htmlUrl: item.author.html_url,
          });

          const commitDate = new Date(
            item.commit.author?.date ?? item.commit.committer?.date ?? Date.now()
          );
          const message = item.commit.message ?? "";
          const firstLine = message.split(/\r?\n/)[0]?.slice(0, 140) || "Commit";
          const isConventional = isConventionalCommitMessage(message);
          const commitExternalId = `commit:${ghRepo.id}:${item.sha}`;

          // Skip already-synced commits using in-memory set (0 DB queries!)
          if (existingIds.has(commitExternalId)) continue;

          let filesSummary = {
            meaningfulLines: 10,
            hasTests: false,
            totalAdditions: 0,
            totalDeletions: 0,
            meaningfulFilesCount: 1,
          };
          try {
            const { data: fullCommit } = await octokit.rest.repos.getCommit({
              owner: org,
              repo: ghRepo.name,
              ref: item.sha,
            });
            if (fullCommit.files) {
              filesSummary = calculateMeaningfulLines(
                fullCommit.files.map((f) => ({
                  filename: f.filename,
                  additions: f.additions,
                  deletions: f.deletions,
                }))
              );
            }
          } catch {
            // Keep fallback summary
          }

          const [priorCommitCount, priorLowValueCommitCount] = await Promise.all([
            countPriorSameDayEvents(
              author.id,
              "COMMIT",
              commitDate,
              commitExternalId
            ),
            countPriorSameDayLowValueCommits(
              author.id,
              commitDate,
              weights.antiGaming.lowValueCommitMaxLines,
              commitExternalId
            ),
          ]);

          const commitHasBody = hasMultiLineCommitBody(message);
          const commitHasLinkedIssue = hasLinkedIssueReference(message);

          const commitScored = scoreContributionEvent(
            {
              type: "COMMIT",
              repoTierWeight: effectiveTierWeight,
              meaningfulLines: filesSummary.meaningfulLines,
              changedFiles: filesSummary.meaningfulFilesCount,
              hasTests: filesSummary.hasTests,
              isConventionalCommit: isConventional,
              commitHasBody,
              commitHasLinkedIssue,
              sameDayPriorCount: priorCommitCount,
              sameDayLowValueCommitCount: priorLowValueCommitCount,
            },
            weights
          );

          await prisma.contributionEvent.create({
            data: {
              externalId: commitExternalId,
              type: "COMMIT",
              contributorId: author.id,
              repositoryId: repoRecord.id,
              occurredAt: commitDate,
              title: firstLine,
              url: item.html_url,
              isPrivateRepo: repoRecord.isPrivate,
              additions: filesSummary.totalAdditions,
              deletions: filesSummary.totalDeletions,
              meaningfulLines: filesSummary.meaningfulLines,
              changedFiles: filesSummary.meaningfulFilesCount,
              hasTests: filesSummary.hasTests,
              isConventionalCommit: isConventional,
              metadata: {
                commitHasBody,
                commitHasLinkedIssue,
              },
              ...commitScored,
              qualityBreakdown: JSON.parse(
                JSON.stringify(commitScored.qualityBreakdown)
              ),
            },
          });
          eventsProcessed += 1;
        }
      } catch {
        // Empty repo or no default branch yet
      }

      // 6. Sync Issues (opened & triaged/closed)
      try {
        const issues = await octokit.paginate(
          octokit.rest.issues.listForRepo,
          {
            owner: org,
            repo: ghRepo.name,
            state: "all",
            since: sinceDate.toISOString(),
            per_page: 50,
          },
          (response, done) => {
            if (response.data.length < 50) done();
            return response.data;
          }
        );

        for (const issue of issues) {
          if (issue.pull_request) continue; // GitHub issues endpoint returns PRs too
          if (!issue.user || isBotLogin(issue.user.login)) continue;

          const author = await upsertContributor({
            githubId: issue.user.id,
            login: issue.user.login,
            avatarUrl: issue.user.avatar_url,
            htmlUrl: issue.user.html_url,
          });

          const createdAt = new Date(issue.created_at);
          const updatedAt = new Date(issue.updated_at);
          if (
            (createdAt >= sinceDate || updatedAt >= sinceDate) &&
            (!untilDate || createdAt <= untilDate)
          ) {
            const issueExternalId = `issue_opened:${ghRepo.id}:${issue.number}`;
            const body = issue.body ?? "";
            const structured = isStructuredMarkdown(body);
            const issueLabels = extractLabelNames(issue.labels);
            const issueTitleLength = issue.title.trim().length;
            const priorIssueCount = await countPriorSameDayEvents(
              author.id,
              "ISSUE_OPENED",
              createdAt,
              issueExternalId
            );

            const issueScored = scoreContributionEvent(
              {
                type: "ISSUE_OPENED",
                repoTierWeight: effectiveTierWeight,
                issueBodyLength: body.trim().length,
                issueTitleLength,
                issueHasLabels: issueLabels.length > 0,
                isStructuredIssue: structured,
                sameDayPriorCount: priorIssueCount,
              },
              weights
            );

            await prisma.contributionEvent.upsert({
              where: { externalId: issueExternalId },
              create: {
                externalId: issueExternalId,
                type: "ISSUE_OPENED",
                contributorId: author.id,
                repositoryId: repoRecord.id,
                occurredAt: createdAt,
                title: `Issue #${issue.number}: ${issue.title}`,
                url: issue.html_url,
                isPrivateRepo: repoRecord.isPrivate,
                metadata: {
                  issueNumber: issue.number,
                  issueBodyLength: body.trim().length,
                  issueTitleLength,
                  issueHasLabels: issueLabels.length > 0,
                  labels: issueLabels,
                  isStructuredIssue: structured,
                },
                ...issueScored,
                qualityBreakdown: JSON.parse(
                  JSON.stringify(issueScored.qualityBreakdown)
                ),
              },
              update: {
                title: `Issue #${issue.number}: ${issue.title}`,
                isPrivateRepo: repoRecord.isPrivate,
                metadata: {
                  issueNumber: issue.number,
                  issueBodyLength: body.trim().length,
                  issueTitleLength,
                  issueHasLabels: issueLabels.length > 0,
                  labels: issueLabels,
                  isStructuredIssue: structured,
                },
                ...issueScored,
                qualityBreakdown: JSON.parse(
                  JSON.stringify(issueScored.qualityBreakdown)
                ),
              },
            });
            eventsProcessed += 1;
          }
        }
      } catch {
        // Issues disabled on repo
      }

      // Persist incremental progress after every repo
      await prisma.syncLog
        .update({
          where: { id: log.id },
          data: {
            reposProcessed,
            eventsProcessed,
            message: `Syncing ${org} (${reposProcessed}/${repos.length} repos, latest: ${ghRepo.name})...`,
          },
        })
        .catch(() => {});
    }

    await prisma.syncLog.update({
      where: { id: log.id },
      data: {
        status: "SUCCESS",
        reposProcessed,
        eventsProcessed,
        message: `Synced ${reposProcessed} ${reposProcessed === 1 ? "repo" : "repos"} (${scopeLabel}, ${periodLabel}) — ${eventsProcessed} new/updated events`,
        finishedAt: new Date(),
      },
    });

    return { org, reposProcessed, eventsProcessed };
  } catch (error) {
    const message = formatSyncError(error);
    await prisma.syncLog
      .update({
        where: { id: log.id },
        data: {
          status: "FAILED",
          reposProcessed,
          eventsProcessed,
          message,
          finishedAt: new Date(),
        },
      })
      .catch(() => {});
    throw new Error(message);
  }
}

export async function ensureWebhookRepository(
  ghRepo: {
    id: number;
    name: string;
    full_name: string;
    description?: string | null;
    html_url: string;
    language?: string | null;
    private?: boolean;
    archived?: boolean;
    default_branch?: string;
  },
  weights: ScoringWeights
) {
  const inferred = inferDefaultRepoTier(
    ghRepo.name,
    Boolean(ghRepo.archived),
    weights
  );
  const existing = await prisma.repository.findUnique({
    where: { githubId: ghRepo.id },
  });
  const tier = existing?.tier ?? inferred.tier;
  const tierWeight = weights.repoTiers[tier] ?? inferred.weight;

  return prisma.repository.upsert({
    where: { githubId: ghRepo.id },
    create: {
      githubId: ghRepo.id,
      name: ghRepo.name,
      fullName: ghRepo.full_name,
      description: ghRepo.description ?? null,
      htmlUrl: ghRepo.html_url,
      language: ghRepo.language ?? null,
      isPrivate: Boolean(ghRepo.private),
      isArchived: Boolean(ghRepo.archived),
      defaultBranch: ghRepo.default_branch ?? "main",
      tier,
      tierWeight,
      lastSyncedAt: new Date(),
    },
    update: {
      name: ghRepo.name,
      fullName: ghRepo.full_name,
      description: ghRepo.description ?? null,
      htmlUrl: ghRepo.html_url,
      language: ghRepo.language ?? null,
      isPrivate: Boolean(ghRepo.private),
      isArchived: Boolean(ghRepo.archived),
      tierWeight,
      lastSyncedAt: new Date(),
    },
  });
}

export {
  upsertContributor,
  countPriorSameDayEvents,
  countPriorSameDayLowValueCommits,
  getPriorPrReviewState,
  hasGitHubDevelopmentLinkedIssue,
};
