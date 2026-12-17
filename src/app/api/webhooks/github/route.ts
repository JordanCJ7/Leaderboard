import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import type { EventType } from "@prisma/client";
import { isDatabaseConfigured, prisma } from "@/lib/db";
import { getGitHubClient, isGitHubIngestionConfigured } from "@/lib/github/client";
import {
  countPriorSameDayEvents,
  countPriorSameDayLowValueCommits,
  ensureWebhookRepository,
  hasGitHubDevelopmentLinkedIssue,
  upsertContributor,
} from "@/lib/github/sync";
import { scoreContributionEvent } from "@/lib/scoring/engine";
import {
  calculateMeaningfulLines,
  hasLinkedIssueReference,
  isBotLogin,
  isConventionalCommitMessage,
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
          user?: { id: number; login: string; avatar_url?: string; html_url?: string };
        }
      | undefined;

    if (
      pr &&
      pr.user &&
      !isBotLogin(pr.user.login) &&
      (action === "opened" || (action === "closed" && pr.merged))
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

      // Remove prior PR_OPENED event when PR is merged so points/deltas are never duplicated
      if (pr.merged) {
        await prisma.contributionEvent.deleteMany({
          where: { externalId: `pr:${repoPayload.id}:${pr.number}:PR_OPENED` },
        });
      }

      const [ownerName, repoName] = repoPayload.full_name.split("/");
      let meaningfulLines = (pr.additions ?? 0) + (pr.deletions ?? 0);
      let hasTests = false;
      let totalAdditions = pr.additions ?? 0;
      let totalDeletions = pr.deletions ?? 0;
      let changedFiles = pr.changed_files ?? 0;
      let linkedIssue = hasLinkedIssueReference(`${pr.title} ${bodyText}`);

      if (isGitHubIngestionConfigured() && ownerName && repoName) {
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

          if (!linkedIssue) {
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
          hasTests,
          prBodyLength: bodyText.trim().length,
          sameDayPriorCount: prior,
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
          additions: totalAdditions,
          deletions: totalDeletions,
          meaningfulLines,
          changedFiles,
          hasLinkedIssue: linkedIssue,
          hasTests,
          metadata: { prNumber: pr.number, prBodyLength: bodyText.trim().length },
          ...scored,
          qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
        },
        update: {
          occurredAt,
          title: `PR #${pr.number}: ${pr.title}`,
          isPrivateRepo: repoRecord.isPrivate,
          additions: totalAdditions,
          deletions: totalDeletions,
          meaningfulLines,
          changedFiles,
          hasLinkedIssue: linkedIssue,
          hasTests,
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
      action === "submitted" &&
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
      const bodyLen = (review.body ?? "").trim().length;
      const prior = await countPriorSameDayEvents(
        reviewer.id,
        "CODE_REVIEW",
        occurredAt,
        externalId
      );

      const scored = scoreContributionEvent(
        {
          type: "CODE_REVIEW",
          repoTierWeight: repoRecord.tierWeight,
          reviewState: review.state.toUpperCase(),
          reviewBodyLength: bodyLen,
          ledToChanges: review.state.toUpperCase() === "CHANGES_REQUESTED",
          isSelfReview,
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
          metadata: { isSelfReview, prNumber: pr.number },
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
          user?: { id: number; login: string; avatar_url?: string; html_url?: string };
        }
      | undefined;
    const sender = payload.sender as
      | { id: number; login: string; avatar_url?: string; html_url?: string }
      | undefined;

    if (issue && action === "opened" && issue.user && !isBotLogin(issue.user.login)) {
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
          isStructuredIssue: structured,
          sameDayPriorCount: prior,
        },
        weights
      );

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
          metadata: {
            issueBodyLength: body.trim().length,
            isStructuredIssue: structured,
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
    } else if (
      issue &&
      action === "closed" &&
      sender &&
      !isBotLogin(sender.login)
    ) {
      const triager = await upsertContributor({
        githubId: sender.id,
        login: sender.login,
        avatarUrl: sender.avatar_url,
        htmlUrl: sender.html_url,
      });

      const occurredAt = new Date(issue.closed_at ?? Date.now());
      const externalId = `issue_triaged:${repoPayload.id}:${issue.number}`;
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
          sameDayPriorCount: prior,
        },
        weights
      );

      await prisma.contributionEvent.upsert({
        where: { externalId },
        create: {
          externalId,
          type: "ISSUE_TRIAGED",
          contributorId: triager.id,
          repositoryId: repoRecord.id,
          occurredAt,
          title: `Closed Issue #${issue.number}: ${issue.title}`,
          url: issue.html_url,
          isPrivateRepo: repoRecord.isPrivate,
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

        const scored = scoreContributionEvent(
          {
            type: "COMMIT",
            repoTierWeight: repoRecord.tierWeight,
            meaningfulLines: filesSummary.meaningfulLines,
            changedFiles: filesSummary.meaningfulFilesCount,
            hasTests: filesSummary.hasTests,
            isConventionalCommit: isConv,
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
            ...scored,
            qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
          },
          update: {
            additions: filesSummary.totalAdditions,
            deletions: filesSummary.totalDeletions,
            meaningfulLines: filesSummary.meaningfulLines,
            changedFiles: filesSummary.meaningfulFilesCount,
            hasTests: filesSummary.hasTests,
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
