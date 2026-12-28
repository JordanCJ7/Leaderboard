import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import type { EventType } from "@prisma/client";
import { isDatabaseConfigured, prisma } from "@/lib/db";
import { getGitHubClient, isGitHubIngestionConfigured } from "@/lib/github/client";
import {
  countPriorSameDayEvents,
  countPriorSameDayLowValueCommits,
  ensureWebhookRepository,
  getPriorPrReviewState,
  hasGitHubDevelopmentLinkedIssue,
  upsertContributor,
} from "@/lib/github/sync";
import {
  scoreContributionEvent,
  type IssueTriageActionKind,
} from "@/lib/scoring/engine";
import {
  calculateMeaningfulLines,
  extractLabelNames,
  hasLinkedIssueReference,
  hasMultiLineCommitBody,
  hasNoIssueLabel,
  isBotLogin,
  isConventionalCommitMessage,
  isMaintainerAssociation,
  isStructuredMarkdown,
} from "@/lib/scoring/filter";
import { getActiveScoringWeights } from "@/lib/scoring/recalculate";

function verifyGitHubSignature(
  payload: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expected = `sha256=${crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex")}`;
  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function POST(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 }
    );
  }

  const secret = process.env.GITHUB_WEBHOOK_SECRET?.trim();
  const rawBody = await req.text();

  if (secret) {
    const signature = req.headers.get("x-hub-signature-256");
    if (!verifyGitHubSignature(rawBody, signature, secret)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  }

  const eventName = req.headers.get("x-github-event");
  if (!eventName || eventName === "ping") {
    return NextResponse.json({ ok: true, event: eventName ?? "ping" });
  }

  const payload = JSON.parse(rawBody) as Record<string, unknown>;
  const repoPayload = payload.repository as
    | {
        id: number;
        name: string;
        full_name: string;
        description?: string | null;
        html_url: string;
        language?: string | null;
        private?: boolean;
        archived?: boolean;
        default_branch?: string;
      }
    | undefined;

  if (!repoPayload) {
    return NextResponse.json({ ok: true, ignored: "no_repository" });
  }

  const weights = await getActiveScoringWeights();
  const repoRecord = await ensureWebhookRepository(repoPayload, weights);

  let processed = 0;

  if (eventName === "pull_request") {
    const action = payload.action as string | undefined;
    const pr = payload.pull_request as
      | {
          number: number;
          title: string;
          body?: string | null;
          html_url: string;
          merged?: boolean;
          merged_at?: string | null;
          created_at: string;
          additions?: number;
          deletions?: number;
          changed_files?: number;
          labels?: Array<{ name?: string | null } | string>;
          user?: { id: number; login: string; avatar_url?: string; html_url?: string };
        }
      | undefined;

    if (
      pr &&
      pr.user &&
      !isBotLogin(pr.user.login) &&
      (action === "opened" ||
        (action === "closed" && pr.merged) ||
        action === "edited" ||
        action === "labeled" ||
        action === "unlabeled")
    ) {
      const contributor = await upsertContributor({
        githubId: pr.user.id,
        login: pr.user.login,
        avatarUrl: pr.user.avatar_url,
        htmlUrl: pr.user.html_url,
      });

      const eventType: EventType = pr.merged ? "PR_MERGED" : "PR_OPENED";
      const occurredAt = new Date(pr.merged_at ?? pr.created_at);
      const externalId = `pr:${repoPayload.id}:${pr.number}:${eventType}`;
      const bodyText = pr.body ?? "";
      const prLabels = extractLabelNames(pr.labels);
      const noIssueLabel = hasNoIssueLabel(prLabels);
      const isMetadataRefresh =
        action === "edited" || action === "labeled" || action === "unlabeled";

      // Remove prior PR_OPENED event when PR is merged so points/deltas are never duplicated
      if (pr.merged) {
        await prisma.contributionEvent.deleteMany({
          where: { externalId: `pr:${repoPayload.id}:${pr.number}:PR_OPENED` },
        });
      }

      const existingPr = isMetadataRefresh
        ? await prisma.contributionEvent.findUnique({ where: { externalId } })
        : null;

      const [ownerName, repoName] = repoPayload.full_name.split("/");
      let meaningfulLines = existingPr?.meaningfulLines ?? (pr.additions ?? 0) + (pr.deletions ?? 0);
      let hasTests = existingPr?.hasTests ?? false;
      let totalAdditions = existingPr?.additions ?? pr.additions ?? 0;
      let totalDeletions = existingPr?.deletions ?? pr.deletions ?? 0;
      let changedFiles = existingPr?.changedFiles ?? pr.changed_files ?? 0;
      const ciPassed = existingPr?.ciPassed ?? null;
      let linkedIssue =
        Boolean(existingPr?.hasLinkedIssue) ||
        hasLinkedIssueReference(`${pr.title} ${bodyText}`);

      if (!isMetadataRefresh && isGitHubIngestionConfigured() && ownerName && repoName) {
        try {
          const octokit = getGitHubClient();
          const { data: prFiles } = await octokit.rest.pulls.listFiles({
            owner: ownerName,
            repo: repoName,
            pull_number: pr.number,
            per_page: 100,
          });
          const summary = calculateMeaningfulLines(
            prFiles.map((f) => ({
              filename: f.filename,
              additions: f.additions,
              deletions: f.deletions,
            }))
          );
          meaningfulLines = summary.meaningfulLines;
          hasTests = summary.hasTests;
          totalAdditions = summary.totalAdditions;
          totalDeletions = summary.totalDeletions;
          changedFiles = prFiles.length;

          if (!linkedIssue && !noIssueLabel) {
            linkedIssue = await hasGitHubDevelopmentLinkedIssue(
              octokit,
              ownerName,
              repoName,
              pr.number
            );
          }
        } catch {
          // Keep payload fallback metrics
        }
      } else if (
        isMetadataRefresh &&
        !linkedIssue &&
        !noIssueLabel &&
        isGitHubIngestionConfigured() &&
        ownerName &&
        repoName
      ) {
        try {
          const octokit = getGitHubClient();
          linkedIssue = await hasGitHubDevelopmentLinkedIssue(
            octokit,
            ownerName,
            repoName,
            pr.number
          );
        } catch {
          // Ignore lookup error
        }
      }

      const prior = await countPriorSameDayEvents(
        contributor.id,
        eventType,
        occurredAt,
        externalId
      );

      const scored = scoreContributionEvent(
        {
          type: eventType,
          repoTierWeight: repoRecord.tierWeight,
          meaningfulLines,
          changedFiles,
          hasLinkedIssue: linkedIssue,
          hasNoIssueLabel: noIssueLabel,
          ciPassed,
          hasTests,
          prBodyLength: bodyText.trim().length,
          sameDayPriorCount: prior,
        },
        weights
      );

      const nextMeta = {
        ...((existingPr?.metadata ?? {}) as Record<string, unknown>),
        prNumber: pr.number,
        prBodyLength: bodyText.trim().length,
        labels: prLabels,
        hasNoIssueLabel: noIssueLabel,
      };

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
          additions: totalAdditions,
          deletions: totalDeletions,
          meaningfulLines,
          changedFiles,
          hasLinkedIssue: linkedIssue,
          ciPassed,
          hasTests,
          metadata: nextMeta,
          ...scored,
          qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
        },
        update: {
          occurredAt: existingPr?.occurredAt ?? occurredAt,
          title: `PR #${pr.number}: ${pr.title}`,
          isPrivateRepo: repoRecord.isPrivate,
          additions: totalAdditions,
          deletions: totalDeletions,
          meaningfulLines,
          changedFiles,
          hasLinkedIssue: linkedIssue,
          hasTests,
          metadata: nextMeta,
          ...scored,
          qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
        },
      });
      processed += 1;
    }
  } else if (eventName === "pull_request_review") {
    const action = payload.action as string | undefined;
    const review = payload.review as
      | {
          id: number;
          body?: string | null;
          state: string;
          html_url?: string;
          submitted_at?: string;
          user?: { id: number; login: string; avatar_url?: string; html_url?: string };
        }
      | undefined;
    const pr = payload.pull_request as
      | {
          number: number;
          title: string;
          html_url: string;
          user?: { id: number };
        }
      | undefined;

    if (
      (action === "submitted" || action === "edited") &&
      review &&
      pr &&
      review.user &&
      !isBotLogin(review.user.login)
    ) {
      const reviewer = await upsertContributor({
        githubId: review.user.id,
        login: review.user.login,
        avatarUrl: review.user.avatar_url,
        htmlUrl: review.user.html_url,
      });

      const occurredAt = new Date(review.submitted_at ?? Date.now());
      const externalId = `review:${repoPayload.id}:${pr.number}:${review.id}`;
      const isSelfReview = pr.user?.id === review.user.id;
      const reviewBody = review.body ?? "";
      const bodyLen = reviewBody.trim().length;
      const hasStructuredFeedback = isStructuredMarkdown(reviewBody);

      const [prior, priorPrReview] = await Promise.all([
        countPriorSameDayEvents(
          reviewer.id,
          "CODE_REVIEW",
          occurredAt,
          externalId
        ),
        isSelfReview
          ? Promise.resolve({ maxQuality: null, count: 0 })
          : getPriorPrReviewState(
              reviewer.id,
              repoRecord.id,
              repoPayload.id,
              pr.number,
              externalId
            ),
      ]);

      const scored = scoreContributionEvent(
        {
          type: "CODE_REVIEW",
          repoTierWeight: repoRecord.tierWeight,
          reviewState: review.state.toUpperCase(),
          reviewBodyLength: bodyLen,
          reviewHasStructuredFeedback: hasStructuredFeedback,
          ledToChanges: review.state.toUpperCase() === "CHANGES_REQUESTED",
          isSelfReview,
          priorPrReviewQuality: priorPrReview.maxQuality,
          priorPrReviewCount: priorPrReview.count,
          sameDayPriorCount: prior,
        },
        weights
      );

      await prisma.contributionEvent.upsert({
        where: { externalId },
        create: {
          externalId,
          type: "CODE_REVIEW",
          contributorId: reviewer.id,
          repositoryId: repoRecord.id,
          occurredAt,
          title: `Reviewed PR #${pr.number}: ${pr.title}`,
          url: review.html_url ?? pr.html_url,
          isPrivateRepo: repoRecord.isPrivate,
          reviewState: review.state.toUpperCase(),
          reviewBodyLength: bodyLen,
          ledToChanges: review.state.toUpperCase() === "CHANGES_REQUESTED",
          metadata: {
            isSelfReview,
            prNumber: pr.number,
            reviewHasStructuredFeedback: hasStructuredFeedback,
          },
          ...scored,
          qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
        },
        update: {
          reviewBodyLength: bodyLen,
          metadata: {
            isSelfReview,
            prNumber: pr.number,
            reviewHasStructuredFeedback: hasStructuredFeedback,
          },
          ...scored,
          qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
        },
      });
      processed += 1;
    }
  } else if (eventName === "issues") {
    const action = payload.action as string | undefined;
    const issue = payload.issue as
      | {
          number: number;
          title: string;
          body?: string | null;
          html_url: string;
          created_at: string;
          closed_at?: string | null;
          author_association?: string | null;
          labels?: Array<{ name?: string | null } | string>;
          pull_request?: unknown;
          user?: { id: number; login: string; avatar_url?: string; html_url?: string };
        }
      | undefined;
    const sender = payload.sender as
      | { id: number; login: string; avatar_url?: string; html_url?: string }
      | undefined;

    if (
      issue &&
      !issue.pull_request &&
      issue.user &&
      !isBotLogin(issue.user.login) &&
      (action === "opened" ||
        action === "edited" ||
        action === "labeled" ||
        action === "unlabeled")
    ) {
      const contributor = await upsertContributor({
        githubId: issue.user.id,
        login: issue.user.login,
        avatarUrl: issue.user.avatar_url,
        htmlUrl: issue.user.html_url,
      });

      const occurredAt = new Date(issue.created_at);
      const externalId = `issue_opened:${repoPayload.id}:${issue.number}`;
      const body = issue.body ?? "";
      const structured = isStructuredMarkdown(body);
      const issueLabels = extractLabelNames(issue.labels);
      const issueTitleLength = issue.title.trim().length;
      const prior = await countPriorSameDayEvents(
        contributor.id,
        "ISSUE_OPENED",
        occurredAt,
        externalId
      );

      const scored = scoreContributionEvent(
        {
          type: "ISSUE_OPENED",
          repoTierWeight: repoRecord.tierWeight,
          issueBodyLength: body.trim().length,
          issueTitleLength,
          issueHasLabels: issueLabels.length > 0,
          isStructuredIssue: structured,
          sameDayPriorCount: prior,
        },
        weights
      );

      const issueMeta = {
        issueNumber: issue.number,
        issueBodyLength: body.trim().length,
        issueTitleLength,
        issueHasLabels: issueLabels.length > 0,
        labels: issueLabels,
        isStructuredIssue: structured,
      };

      await prisma.contributionEvent.upsert({
        where: { externalId },
        create: {
          externalId,
          type: "ISSUE_OPENED",
          contributorId: contributor.id,
          repositoryId: repoRecord.id,
          occurredAt,
          title: `Issue #${issue.number}: ${issue.title}`,
          url: issue.html_url,
          isPrivateRepo: repoRecord.isPrivate,
          metadata: issueMeta,
          ...scored,
          qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
        },
        update: {
          title: `Issue #${issue.number}: ${issue.title}`,
          metadata: issueMeta,
          ...scored,
          qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
        },
      });
      processed += 1;
    }

    // Option B: Points-only maintainer triage actions (closed, labeled, assigned)
    if (
      issue &&
      !issue.pull_request &&
      sender &&
      !isBotLogin(sender.login) &&
      (action === "closed" || action === "labeled" || action === "assigned")
    ) {
      const triager = await upsertContributor({
        githubId: sender.id,
        login: sender.login,
        avatarUrl: sender.avatar_url,
        htmlUrl: sender.html_url,
      });

      const isMaintainer =
        action === "labeled" ||
        action === "assigned" ||
        isMaintainerAssociation(issue.author_association) ||
        Boolean(triager.orgRole) ||
        sender.id !== issue.user?.id;

      if (isMaintainer) {
        const triageActionKind: IssueTriageActionKind =
          action === "labeled"
            ? "label"
            : action === "assigned"
              ? "assign"
              : "close";
        const occurredAt =
          action === "closed"
            ? new Date(issue.closed_at ?? Date.now())
            : new Date();
        const externalId = `issue_triaged:${repoPayload.id}:${issue.number}:${action}:${sender.id}`;
        const prior = await countPriorSameDayEvents(
          triager.id,
          "ISSUE_TRIAGED",
          occurredAt,
          externalId
        );

        const scored = scoreContributionEvent(
          {
            type: "ISSUE_TRIAGED",
            repoTierWeight: repoRecord.tierWeight,
            triageActionKind,
            sameDayPriorCount: prior,
          },
          weights
        );

        const actionVerb =
          triageActionKind === "label"
            ? "Labeled"
            : triageActionKind === "assign"
              ? "Assigned"
              : "Closed";

        await prisma.contributionEvent.upsert({
          where: { externalId },
          create: {
            externalId,
            type: "ISSUE_TRIAGED",
            contributorId: triager.id,
            repositoryId: repoRecord.id,
            occurredAt,
            title: `${actionVerb} Issue #${issue.number}: ${issue.title}`,
            url: issue.html_url,
            isPrivateRepo: repoRecord.isPrivate,
            metadata: {
              issueNumber: issue.number,
              triageActionKind,
              triageBodyLength: 0,
            },
            ...scored,
            qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
          },
          update: {
            ...scored,
            qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
          },
        });
        processed += 1;
      }
    }
  } else if (eventName === "issue_comment") {
    const action = payload.action as string | undefined;
    const issue = payload.issue as
      | {
          number: number;
          title: string;
          html_url: string;
          pull_request?: unknown;
        }
      | undefined;
    const comment = payload.comment as
      | {
          id: number;
          body?: string | null;
          html_url?: string;
          created_at?: string;
          user?: { id: number; login: string; avatar_url?: string; html_url?: string };
        }
      | undefined;

    if (
      action === "created" &&
      issue &&
      !issue.pull_request &&
      comment &&
      comment.user &&
      !isBotLogin(comment.user.login)
    ) {
      const bodyLen = (comment.body ?? "").trim().length;
      if (bodyLen >= 40) {
        const commenter = await upsertContributor({
          githubId: comment.user.id,
          login: comment.user.login,
          avatarUrl: comment.user.avatar_url,
          htmlUrl: comment.user.html_url,
        });

        const occurredAt = new Date(comment.created_at ?? Date.now());
        const externalId = `issue_comment:${repoPayload.id}:${issue.number}:${comment.id}`;
        const prior = await countPriorSameDayEvents(
          commenter.id,
          "ISSUE_TRIAGED",
          occurredAt,
          externalId
        );

        const scored = scoreContributionEvent(
          {
            type: "ISSUE_TRIAGED",
            repoTierWeight: repoRecord.tierWeight,
            triageActionKind: "comment",
            triageBodyLength: bodyLen,
            sameDayPriorCount: prior,
          },
          weights
        );

        await prisma.contributionEvent.upsert({
          where: { externalId },
          create: {
            externalId,
            type: "ISSUE_TRIAGED",
            contributorId: commenter.id,
            repositoryId: repoRecord.id,
            occurredAt,
            title: `Commented on Issue #${issue.number}: ${issue.title}`,
            url: comment.html_url ?? issue.html_url,
            isPrivateRepo: repoRecord.isPrivate,
            metadata: {
              issueNumber: issue.number,
              triageActionKind: "comment",
              triageBodyLength: bodyLen,
            },
            ...scored,
            qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
          },
          update: {
            ...scored,
            qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
          },
        });
        processed += 1;
      }
    }
  } else if (eventName === "push") {
    const ref = payload.ref as string | undefined;
    const commits = (payload.commits as Array<{
      id: string;
      message: string;
      timestamp: string;
      url: string;
      author?: { username?: string; name?: string };
    }>) ?? [];
    const sender = payload.sender as
      | { id: number; login: string; avatar_url?: string; html_url?: string }
      | undefined;

    if (ref === `refs/heads/${repoRecord.defaultBranch}` && sender && !isBotLogin(sender.login)) {
      const contributor = await upsertContributor({
        githubId: sender.id,
        login: sender.login,
        avatarUrl: sender.avatar_url,
        htmlUrl: sender.html_url,
      });

      const [ownerName, repoName] = repoPayload.full_name.split("/");
      const octokit = isGitHubIngestionConfigured() ? getGitHubClient() : null;

      for (const c of commits.slice(0, 20)) {
        const externalId = `commit:${repoPayload.id}:${c.id}`;
        const occurredAt = new Date(c.timestamp || Date.now());
        const isConv = isConventionalCommitMessage(c.message);

        let filesSummary = {
          meaningfulLines: 10,
          hasTests: false,
          totalAdditions: 0,
          totalDeletions: 0,
          meaningfulFilesCount: 1,
        };

        if (octokit && ownerName && repoName) {
          try {
            const { data: fullCommit } = await octokit.rest.repos.getCommit({
              owner: ownerName,
              repo: repoName,
              ref: c.id,
            });
            if (fullCommit.parents && fullCommit.parents.length > 1) {
              continue; // Skip merge commits
            }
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
        }

        const [prior, priorLowValue] = await Promise.all([
          countPriorSameDayEvents(
            contributor.id,
            "COMMIT",
            occurredAt,
            externalId
          ),
          countPriorSameDayLowValueCommits(
            contributor.id,
            occurredAt,
            weights.antiGaming.lowValueCommitMaxLines,
            externalId
          ),
        ]);

        const commitHasBody = hasMultiLineCommitBody(c.message);
        const commitHasLinkedIssue = hasLinkedIssueReference(c.message);

        const scored = scoreContributionEvent(
          {
            type: "COMMIT",
            repoTierWeight: repoRecord.tierWeight,
            meaningfulLines: filesSummary.meaningfulLines,
            changedFiles: filesSummary.meaningfulFilesCount,
            hasTests: filesSummary.hasTests,
            isConventionalCommit: isConv,
            commitHasBody,
            commitHasLinkedIssue,
            sameDayPriorCount: prior,
            sameDayLowValueCommitCount: priorLowValue,
          },
          weights
        );

        await prisma.contributionEvent.upsert({
          where: { externalId },
          create: {
            externalId,
            type: "COMMIT",
            contributorId: contributor.id,
            repositoryId: repoRecord.id,
            occurredAt,
            title: c.message.split(/\r?\n/)[0]?.slice(0, 140) || "Commit",
            url: c.url,
            isPrivateRepo: repoRecord.isPrivate,
            additions: filesSummary.totalAdditions,
            deletions: filesSummary.totalDeletions,
            meaningfulLines: filesSummary.meaningfulLines,
            changedFiles: filesSummary.meaningfulFilesCount,
            hasTests: filesSummary.hasTests,
            isConventionalCommit: isConv,
            metadata: {
              commitHasBody,
              commitHasLinkedIssue,
            },
            ...scored,
            qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
          },
          update: {
            additions: filesSummary.totalAdditions,
            deletions: filesSummary.totalDeletions,
            meaningfulLines: filesSummary.meaningfulLines,
            changedFiles: filesSummary.meaningfulFilesCount,
            hasTests: filesSummary.hasTests,
            metadata: {
              commitHasBody,
              commitHasLinkedIssue,
            },
            ...scored,
            qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
          },
        });
        processed += 1;
      }
    }
  }

  return NextResponse.json({ ok: true, event: eventName, processed });
}
