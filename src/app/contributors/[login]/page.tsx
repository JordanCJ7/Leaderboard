import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Layers,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getContributorProfile } from "@/lib/queries/analytics";
import { cn, formatMultiplier, formatScore } from "@/lib/utils";
import { QualityBadge, TierBadge } from "@/components/Badges";
import { ContributorCharts } from "@/components/ContributorCharts";
import { ScoreReceiptTable } from "@/components/ScoreReceiptTable";

export const dynamic = "force-dynamic";

export default async function ContributorDetailPage({
  params,
}: {
  params: Promise<{ login: string }>;
}) {
  const { login } = await params;
  const session = await getSession();
  const canViewPrivate = Boolean(session?.isOrgMember);
  const profile = await getContributorProfile(login, canViewPrivate);

  if (!profile) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to Leaderboard
      </Link>

      {/* Profile Header */}
      <div className="surface-card flex flex-col justify-between gap-5 p-6 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          {profile.contributor.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.contributor.avatarUrl}
              alt={profile.contributor.login}
              className="h-16 w-16 rounded-full ring-2 ring-[var(--border-strong)]"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-lg font-bold">
              {profile.contributor.login.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-[var(--text-primary)]">
                {profile.contributor.name || profile.contributor.login}
              </h1>
              {profile.contributor.orgRole === "owner" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-medium text-[var(--accent-secondary)] ring-1 ring-indigo-500/30">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Org Owner
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-3 text-sm text-[var(--text-secondary)]">
              <span>@{profile.contributor.login}</span>
              {profile.contributor.htmlUrl && (
                <a
                  href={profile.contributor.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[var(--accent-primary)] hover:underline"
                >
                  GitHub Profile
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 sm:text-right">
          <div className="surface-elevated px-4 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              Total Score
            </div>
            <div className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
              {formatScore(profile.stats.totalScore)}
            </div>
            {profile.multiRepo.multiplier > 1 && (
              <div className="mt-0.5 text-[11px] font-medium tabular-nums text-[var(--accent-secondary)]">
                {formatScore(profile.stats.rawScore)} raw ×{" "}
                {formatMultiplier(profile.multiRepo.multiplier)} (+
                {formatScore(profile.multiRepo.bonusPoints)})
              </div>
            )}
          </div>
          <div className="surface-elevated px-4 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              Avg Quality
            </div>
            <div className="mt-1">
              <QualityBadge multiplier={profile.stats.avgQualityMultiplier} />
            </div>
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          { label: "PRs Merged", value: profile.stats.prsMerged },
          { label: "Code Reviews", value: profile.stats.reviews },
          { label: "Commits", value: profile.stats.commits },
          { label: "Issues", value: profile.stats.issues },
          { label: "Active Days", value: profile.stats.activeDays },
        ].map((stat) => (
          <div key={stat.label} className="surface-card p-4">
            <div className="text-xs text-[var(--text-secondary)]">
              {stat.label}
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Quality of Work Breakdown by Factor */}
      <div className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Quality of Work by Factor
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Separate deterministic quality averages for pull requests, code reviews, commits, and issues
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span>Overall:</span>
            <QualityBadge multiplier={profile.stats.qualityByFactor.overall} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "PR Quality",
              value: profile.stats.qualityByFactor.pr,
              count: profile.stats.qualityByFactor.counts.pr,
              unit: "PRs",
            },
            {
              label: "Review Quality",
              value: profile.stats.qualityByFactor.review,
              count: profile.stats.qualityByFactor.counts.review,
              unit: "reviews",
            },
            {
              label: "Commit Quality",
              value: profile.stats.qualityByFactor.commit,
              count: profile.stats.qualityByFactor.counts.commit,
              unit: "commits",
            },
            {
              label: "Issue Quality",
              value: profile.stats.qualityByFactor.issue,
              count: profile.stats.qualityByFactor.counts.issue,
              unit: "issues",
            },
          ].map((factor) => (
            <div key={factor.label} className="surface-elevated p-3.5">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                {factor.label}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                {factor.value !== null ? (
                  <QualityBadge multiplier={factor.value} />
                ) : (
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    No data
                  </span>
                )}
                <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                  {factor.count} {factor.unit}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Cross-Repo Depth & Breadth Multiplier */}
      <div className="surface-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers
                className="h-4 w-4 text-[var(--accent-secondary)]"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Cross-Repo Depth &amp; Breadth Bonus
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Repos qualify with ≥{profile.multiRepoConfig.minScorePerRepo} raw
              pts, ≥{profile.multiRepoConfig.minMergedPrsPerRepo} merged PRs, or
              ≥{profile.multiRepoConfig.minSubstantiveReviewsPerRepo} substantive
              reviews (tier-weighted credits).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ring-1",
                profile.multiRepo.multiplier > 1
                  ? profile.multiRepo.concentrationCapped
                    ? "bg-amber-500/15 text-[var(--accent-amber)] ring-amber-500/30"
                    : "bg-indigo-500/15 text-[var(--accent-secondary)] ring-indigo-500/30"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] ring-[var(--border-subtle)]"
              )}
            >
              {profile.multiRepo.tierLabel} ·{" "}
              {formatMultiplier(profile.multiRepo.multiplier)}
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="surface-elevated p-3.5">
            <div className="text-xs text-[var(--text-secondary)]">
              Score Formula
            </div>
            <div className="mt-1 text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {formatScore(profile.multiRepo.rawScore)} ×{" "}
              {formatMultiplier(profile.multiRepo.multiplier)}
            </div>
            <div className="mt-0.5 text-[11px] tabular-nums text-[var(--accent-emerald)]">
              +{formatScore(profile.multiRepo.bonusPoints)} bonus pts
            </div>
          </div>

          <div className="surface-elevated p-3.5">
            <div className="text-xs text-[var(--text-secondary)]">
              Qualified Repos
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[var(--text-primary)]">
              {profile.multiRepo.qualifiedReposCount}{" "}
              <span className="text-xs font-normal text-[var(--text-secondary)]">
                / {profile.multiRepo.totalReposTouched} touched
              </span>
            </div>
          </div>

          <div className="surface-elevated p-3.5">
            <div className="text-xs text-[var(--text-secondary)]">
              Effective Repo Credits
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[var(--text-primary)]">
              {profile.multiRepo.effectiveRepoCredits}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Prod {profile.multiRepoConfig.tierCredits.PRODUCTION} · Comm{" "}
              {profile.multiRepoConfig.tierCredits.COMMUNITY} · Acad{" "}
              {profile.multiRepoConfig.tierCredits.ACADEMIC}
            </div>
          </div>

          <div className="surface-elevated p-3.5">
            <div className="text-xs text-[var(--text-secondary)]">
              Top Repo Share
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">
              {Math.round(profile.multiRepo.topRepoShare * 100)}%
              {profile.multiRepo.concentrationCapped && (
                <ShieldAlert
                  className="h-4 w-4 text-[var(--accent-amber)]"
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {profile.multiRepo.concentrationCapped
                ? `Capped at ${formatMultiplier(profile.multiRepoConfig.balancedSpreadCapMultiplier)} (> ${Math.round(profile.multiRepoConfig.maxSingleRepoShareForHighBonus * 100)}% in 1 repo)`
                : "Balanced spread"}
            </div>
          </div>
        </div>

        {profile.multiRepo.nextTier && (
          <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
            Need{" "}
            <strong className="text-[var(--text-primary)]">
              {profile.multiRepo.nextTier.creditsNeeded}
            </strong>{" "}
            more qualified repo credits to unlock{" "}
            <strong className="text-[var(--accent-secondary)]">
              {profile.multiRepo.nextTier.label} (
              {formatMultiplier(profile.multiRepo.nextTier.multiplier)})
            </strong>
            .
          </div>
        )}

        {profile.multiRepo.repos.length > 0 && (
          <div
            tabIndex={0}
            role="region"
            aria-label="Per-repository depth qualification breakdown"
            className="table-wrapper mt-4"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th>Repository</th>
                  <th>Tier</th>
                  <th>Raw Score</th>
                  <th>Merged PRs</th>
                  <th>Substantive Reviews</th>
                  <th>Share</th>
                  <th>Depth Status</th>
                </tr>
              </thead>
              <tbody>
                {profile.multiRepo.repos.map((repo) => (
                  <tr key={repo.repositoryId}>
                    <td className="font-medium text-[var(--text-primary)]">
                      {repo.repositoryName}
                    </td>
                    <td>
                      <TierBadge tier={repo.tier} />
                    </td>
                    <td className="tabular-nums">
                      <div className="font-semibold text-[var(--text-primary)]">
                        {formatScore(repo.rawScore)} pts
                      </div>
                      <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            repo.qualified ? "bg-emerald-500" : "bg-sky-500"
                          )}
                          style={{ width: `${repo.scoreProgressPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="tabular-nums">
                      {repo.prsMerged} /{" "}
                      {profile.multiRepoConfig.minMergedPrsPerRepo}
                    </td>
                    <td className="tabular-nums">
                      {repo.substantiveReviews} /{" "}
                      {profile.multiRepoConfig.minSubstantiveReviewsPerRepo}
                    </td>
                    <td className="tabular-nums text-[var(--text-secondary)]">
                      {repo.sharePct}%
                    </td>
                    <td>
                      {repo.qualified ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-emerald)] ring-1 ring-emerald-500/30">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Qualified (+{repo.tierCredit} cr)
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">
                          {repo.scoreProgressPct}% of score gate
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ContributorCharts
        radarData={profile.radarData}
        repoDistribution={profile.repoDistribution}
      />

      <ScoreReceiptTable events={profile.receiptEvents} />
    </div>
  );
}
